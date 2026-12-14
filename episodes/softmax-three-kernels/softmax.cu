// One contiguous vector of finite FP32 logits. CUDA toolkit with C++17.
// GPU test: nvcc -O3 -std=c++17 softmax.cu -o softmax && ./softmax
// CPU test: c++ -O2 -std=c++17 -x c++ softmax.cu -o reference && ./reference
// CPU mode tests the same pair algebra and reduction tree without a CUDA device.
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdio>
#include <cstdlib>
#include <vector>
#ifdef __CUDACC__
#include <cuda_runtime.h>
#define HD __host__ __device__
#else
#define HD
#endif
struct Pair { float m, l; };
constexpr unsigned T = 256;              // power of two
constexpr size_t tile = T * 8;
constexpr size_t block_cap = 4096;       // tune for the target GPU
HD inline Pair empty_pair() { return {-INFINITY, 0.f}; }
HD inline Pair merge_pair(Pair a, Pair b) {
    // Empty lanes must never evaluate exp(-inf - -inf).
    if (a.l == 0.f) return b;
    if (b.l == 0.f) return a;
    if (a.m < b.m) return {b.m, b.l + a.l * expf(a.m - b.m)};
    return {a.m, a.l + b.l * expf(b.m - a.m)};
}
inline unsigned blocks_for(size_t n) {
    return n ? static_cast<unsigned>(std::min(block_cap, 1 + (n - 1) / tile)) : 0;
}
#ifdef __CUDACC__
__device__ Pair reduce_block(Pair acc) {
    __shared__ Pair buf[T];
    const unsigned t = threadIdx.x;
    buf[t] = acc;
    __syncthreads();
    for (unsigned stride = T / 2; stride; stride >>= 1) {
        if (t < stride) buf[t] = merge_pair(buf[t], buf[t + stride]);
        __syncthreads();
    }
    return buf[0];
}
// K1. Each block visits contiguous tiles in a grid-stride loop.
// The last tile can be partial. All threads join the reduction.
__global__ void local_pairs(const float* x, size_t n, Pair* tmp) {
    Pair a = empty_pair();
    for (size_t base = size_t(blockIdx.x) * tile; base < n;
         base += size_t(gridDim.x) * tile) {
        for (size_t j = threadIdx.x; j < tile && base + j < n; j += T)
            a = merge_pair(a, {x[base + j], 1.f});
    }
    a = reduce_block(a);
    if (threadIdx.x == 0) tmp[blockIdx.x] = a;
}
// K2. Exactly one block, even when there are more than T pairs.
__global__ void global_pair(Pair* tmp, unsigned blocks) {
    Pair a = empty_pair();
    for (unsigned i = threadIdx.x; i < blocks; i += T)
        a = merge_pair(a, tmp[i]);
    a = reduce_block(a);
    if (threadIdx.x == 0) tmp[blocks] = a;
}
// K3. Revisit the input and write probabilities in parallel.
__global__ void normalize(const float* x, size_t n, const Pair* full, float* y) {
    const Pair g = *full;
    for (size_t i = size_t(blockIdx.x) * T + threadIdx.x; i < n;
         i += size_t(gridDim.x) * T)
        y[i] = expf(x[i] - g.m) / g.l;
}
// Provide blocks_for(n)+1 pairs of scratch and n floats of output on device.
// Keep these allocations alive until the stream finishes. No host round trip.
cudaError_t softmax(const float* x, size_t n, float* y, Pair* tmp,
                    cudaStream_t stream = nullptr) {
    if (n == 0) return cudaSuccess;
    const unsigned b = blocks_for(n);
    local_pairs<<<b,T,0,stream>>>(x,n,tmp);
    cudaError_t err = cudaGetLastError();
    if (err != cudaSuccess) return err;
    global_pair<<<1,T,0,stream>>>(tmp,b);
    err = cudaGetLastError();
    if (err != cudaSuccess) return err;
    normalize<<<b,T,0,stream>>>(x,n,tmp+b,y);
    return cudaGetLastError();
}
#define CHECK(call) do { cudaError_t e = (call); if (e != cudaSuccess) { \
    std::fprintf(stderr,"%s failed: %s\n", #call,cudaGetErrorString(e)); \
    std::exit(2); } } while (0)
void run(const std::vector<float>& x, std::vector<float>& y) {
    float *in=nullptr, *out=nullptr;
    Pair* tmp=nullptr;
    size_t bytes=x.size()*sizeof(float);
    CHECK(cudaMalloc(&in,bytes));
    CHECK(cudaMalloc(&out,bytes));
    CHECK(cudaMalloc(&tmp,(blocks_for(x.size())+1)*sizeof(Pair)));
    CHECK(cudaMemcpy(in,x.data(),bytes,cudaMemcpyHostToDevice));
    CHECK(softmax(in,x.size(),out,tmp));
    CHECK(cudaDeviceSynchronize());
    CHECK(cudaMemcpy(y.data(),out,bytes,cudaMemcpyDeviceToHost));
    CHECK(cudaFree(tmp)); CHECK(cudaFree(out)); CHECK(cudaFree(in));
}
#else
Pair reduce_host(Pair* q) {
    for (unsigned d=T/2;d;d/=2)
        for (unsigned t=0;t<d;++t) q[t]=merge_pair(q[t],q[t+d]);
    return q[0];
}
void run(const std::vector<float>& x, std::vector<float>& y) {
    unsigned b=blocks_for(x.size());
    std::vector<Pair> part(b);
    Pair q[T];
    for (unsigned r=0;r<b;++r) {
        std::fill_n(q,T,empty_pair());
        for (size_t i=r*tile;i<x.size();i+=b*tile)
            for (size_t j=0;j<tile && i+j<x.size();++j)
                q[j%T]=merge_pair(q[j%T],{x[i+j],1.f});
        part[r]=reduce_host(q);
    }
    std::fill_n(q,T,empty_pair());
    for (unsigned i=0;i<b;++i) q[i%T]=merge_pair(q[i%T],part[i]);
    Pair g=reduce_host(q);
    for (size_t i=0;i<x.size();++i) y[i]=expf(x[i]-g.m)/g.l;
}
#endif
#ifndef SOFTMAX_NO_MAIN
void test(const std::vector<float>& x) {
    std::vector<float> y(x.size());
    run(x,y);
    double m=*std::max_element(x.begin(),x.end()),l=0,sum=0,error=0;
    for (float v:x) l+=std::exp(v-m);
    for (size_t i=0;i<x.size();++i) {
        double ref=std::exp(x[i]-m)/l;
        if (!std::isfinite(y[i]) || y[i]<0) std::exit(3);
        sum+=y[i];
        error=std::max(error,std::abs(y[i]-ref));
    }
    std::printf("N=%zu blocks=%u sum=%.10f max_abs_err=%.3g\n",
                x.size(),blocks_for(x.size()),sum,error);
    if (std::abs(sum-1)>1e-5 || error>2e-6) std::exit(4);
}
int main() {
    test({7}); test({0,0,2,2}); test({1000,1000,1002,1002});
    test({-10000,0,10000}); test(std::vector<float>(4099,-600));
    for (size_t n : {tile-1,tile,tile+1,(T+1)*tile+17,block_cap*tile+13}) {
        std::vector<float> x(n);
        for(size_t i=0;i<n;++i) x[i]=float((i*97)%997)/13.f-1000.f;
        test(x);
    }
}
#endif
