# MoE load balancing and local probability gradients

For the illustrative top-1 Switch objective, take the coefficient as one. Four equally weighted tokens choose two experts, with no padding or drops. Treat hard assignment fractions as constants during differentiation. For rank r, use L_r = (E/T) sum_i f_i sum_{t in r} p_ti with the global valid-token count T. Sum the local contributions for reporting. A framework averaging gradients across replicas needs a corresponding scaling correction. The example does not remove shared-weight gradient synchronization, expert dispatch or the global count exchange.

With p(A) = [0.8,0.7,0.6,0.3], local contributions are 0.625 and 0.475. Changing the remote pair to [0.9,0.4] preserves the hard counts. L changes from 1.1 to 1.2 but dL/dp_t stays (0.375,0.125) before the local softmax Jacobian. If J = P_A², dJ/dp_tA changes from 0.30 to 0.35. All values are illustrative.

## Reading
- [Switch Transformers, equations 4–6](https://arxiv.org/pdf/2101.03961)
- [Demons in the Detail, equations 4–6](https://arxiv.org/pdf/2501.11873#page=3)
- [Megatron Core local probability sums](https://docs.nvidia.com/megatron-core/developer-guide/0.19.0/apidocs/core/core.transformer.moe.moe_utils.html)

Build with build.py, animated-talk make_zh.py, scripts/where.py moe-balance-backward and the standard bilingual voice workflow. Rebuild the model-training overview and the catalog afterwards.

## Layer execution diagrams

The expert-parallel example uses token dispatch and return with all-to-all collectives. The reverse exchanges carry gradients. This is a dependency diagram, not a required ordering between the auxiliary and expert branches. Weighted combine may also supply a main-task gate gradient. Capacity, permutation metadata, and optimizer communications are omitted.

The red branch illustrates a differentiable SUM all-reduce with replicated outputs, as in [PyTorch _AllReduce.backward](https://github.com/pytorch/pytorch/blob/main/torch/distributed/nn/functional.py#L553-L567). It is an illustrative baseline, not a claim that Megatron Core issues this extra collective. Normalize replicated loss contributions consistently. A detached sum for logging has no such backward. See [Megatron Core](https://github.com/NVIDIA/Megatron-LM/blob/main/megatron/core/transformer/moe/moe_utils.py) for the local probability formulation.

In the timing sketch the auxiliary counts are already available locally. After dispatch, enqueue their asynchronous SUM on a communication stream in a consistent order across ranks. Compute experts independently, then join before reading the result in the deferred loss branch. Keep buffers alive and ensure stream dependencies. Dispatch metadata needed by the experts cannot be delayed this way. For independent tasks with no contention, elapsed time through the join is max(C, E), and exposed wait is max(C − E, 0). The example excludes dispatch, combine, loss arithmetic and other training work. The 3, 5 and 7 ms durations are simulated.
