const A=[1,2,3,4],F=[3,5,4,6],P=A.map((_,j)=>A[j&2]*F[j%2]),Q=A.map((_,j)=>A[(j&2)+1]*F[2+j%2]),C=P.map((x,j)=>x+Q[j])
const cell=(x,y,num,color,w=44)=>tag(x,y,w,num,color,21,w*.85)
function matrix(x,y,nums,color,show=()=>true,w=50){
 each(4,j=>{let active=show(j);cell(x+(j%2-.5)*(w+6),y+(Math.floor(j/2)-.5)*(w*.85+6),active?nums[j]:'·',active?(typeof color==='function'?color(j):color):K,w)})
}
function fly(x,y,X,Z,r,num,color,w=37){
 let f=r*r*(3-2*r)
 if(r>0&&r<1)cell(x+(X-x)*f,y+(Z-y)*f,num,color,w)
}
const edge=(x,y,X,Z,col=G)=>{let t=Math.atan2(Z-y,X-x);out+='<path d="M'+x+' '+y+' L'+X+' '+Z+'" fill="none" stroke="'+col+'" stroke-width="2.4"/><path d="M-10 -5L0 0L-10 5" fill="none" stroke="'+col+'" stroke-width="2.4" transform="translate('+X+' '+Z+') rotate('+(t*180/Math.PI)+')"/>'}

 out=''
 let foot=''
 if(s===0){
 let k=s===1&&v>.48?1:0
 tx(186,38,'Input A',M);tx(516,38,'Weights B',B);tx(855,38,s?'Partial sum '+(k+1):'Output C',Y)
 matrix(186,146,A,j=>s?j%2===k?M:K:v<.4||j<2?M:K,()=>true,80)
 matrix(516,146,F,j=>s?Math.floor(j/2)===k?B:K:v<.4||j%2===0?B:K,()=>true,80)
 tx(352,145,'×',W,34);tx(685,145,s?'→':'=',W,34)
 matrix(855,146,s?k?Q:P:C,Y,j=>s?v-k*.48>.085+j*.075:j===0&&v>.8,80)
 if(!s){
 tx(516,275,'C₁₁  =  Row 1 of A  ·  Column 1 of B',G)
 each(4,j=>{let x=[310,440,592,723][j],y=335,r=q(.36+j*.057,.19)
 if(r===1)cell(x,y,[1,3,2,4][j],j%2?B:M)
 else fly([143,473,229,473][j],[109,109,109,183][j],x,y,r,[1,3,2,4][j],j%2?B:M)})
 tx(375,335,'×');tx(516,335,'+');tx(658,335,'×');if(v>.8)tx(810,335,'= 11',Y,27)
 foot='Each output combines two products. Follow the green row and the blue column.'
 }}
 let amd=s>=6,phase=(s-2)%4,brand=amd?'AMD MI300X  ·  CU':'NVIDIA A100  ·  SM',shared=amd?'LDS':'Shared Memory',group=amd?'Wavefront  ·  64 lanes':'Warp  ·  32 threads',unit=amd?'Matrix Core  /  MFMA':'Tensor Core  /  MMA'
 const zeros=[0,0,0,0],pos=(x,y,j,w=48)=>[x+(j%2-.5)*(w+6),y+((j>>1)-.5)*(w*.85+6)]
 function move(x,y,X,Z,r,arr,col,w=48){each(4,j=>fly(...pos(x,y,j,w),...pos(X,Z,j,w),r,arr[j],col,w-4))}
 function lanes(x,y,total,progress){
 each(total,j=>rect(x+(j%16-7.5)*12,y+(Math.floor(j/16)-(total/16-1)/2)*14,10,10,(j+.5)/total<=progress?j%2?B:M:K))
 }
 if(s===1||s===4||s===8){
 let k=v>=.50?1:0,old=k?P:zeros,res=k?C:P,prod=k?Q:P
 let r=q(.05+k*.50,.17),m=q(.28+k*.50,.145)
 tx(182,33,s===1?'Inputs':brand,W,21);tx(520,33,s===1?'Four running sums':unit,W,21);tx(866,33,s===1?'Partial sums':'Accumulator tile',Y,21)
 matrix(170,124,A,j=>j%2===k?M:K,()=>true,53);matrix(170,270,F,j=>(j>>1)===k?B:K,()=>true,53)
 tx(63,124,'A',M,27);tx(63,270,'B',B,27)
 each(4,j=>{
 let ai=2*(j>>1)+k,bi=k*2+j%2,y=91+70*j
 rect(516,y,406,59,'var(--panel)')
 tx(359,y,'C'+['₁₁','₁₂','₂₁','₂₂'][j],G,19)
 if(r===1){cell(419,y,A[ai],M,39);cell(500,y,F[bi],B,39)}
 tx(460,y,'×');tx(542,y,'+');tx(578,y,old[j],Y);tx(619,y,'=')
 if(m>0)tx(672,y,res[j],Y,24)
 fly(...pos(170,124,ai,53),419,y,r,A[ai],M)
 fly(...pos(170,270,bi,53),500,y,r,F[bi],B)
 fly(672,y,...pos(865,186,j,75),m,res[j],Y)
 })
 matrix(865,186,m>=1?res:old,Y,()=>true,75)
 tx(865,311,m===1?'Term '+(k+1)+' added':'Previous value',G,19)
 foot=(s===1?'Dot product':group)+' ｜ '+(k?'3 + 2 × 4 = 11':'0 + 1 × 3 = 3')+'   ·   Arithmetic only'
 }
 if(s>=2&&s<=9&&phase<2){
 let first=phase===0
 let rr=first?q(.43,.34):1,reg=first?0:q(.48,.29)
 rect(621,193,758,353,'var(--panel)')
 tx(105,42,'Global memory',W,21);tx(377,42,brand,W,20)
 tx(700,42,group,G,19)
 tx(105,75,'HBM',G,17);tx(364,82,shared,M,20);tx(698,82,amd?'Vector registers':'Register fragments',W,18)
 each(2,j=>{
 let arr=j?F:A,col=j?B:M,y=151+j*136
 matrix(104,y,arr,col,()=>true,47)
 matrix(364,y,arr,col,()=>rr===1,47)
 matrix(692,y,arr,col,()=>reg===1,47)
 edge(165,y,301,y,rr<1?G:M);edge(426,y,626,y,reg===1?M:G)
 move(104,y,364,y,rr,arr,col)
 move(364,y,692,y,reg,arr,col)
 })
 tx(232,219,amd?'Direct to LDS':'cp.async',W,17)
 tx(527,219,amd?'Read LDS':'ldmatrix',W,17)
 tx(883,135,'Initial sum',Y,18);matrix(881,215,zeros,Y,()=>true,45)
 lanes(526,337,amd?64:32,first?0:q(.18,.53))
 if(!first&&!amd&&v<.45){
 let x=339,y=128
 rect(x,y,48,44,Y);cell(x,y,'1',M,39)
 tx(510,98,'1 → ×3、×5',Y,17)
 }
 foot=first?(rr===1?'Wait for the copies and synchronize before sharing the tile.':'Both input tiles move on chip. The accumulator still holds zeros.'):'Each square is a lane. The diagram gathers the register fragments for readability.'
 }
 if(s===5||s===9){
 let r=q(.14,.27),m=amd?q(.09,.37):q(.52,.31)
 tx(186,48,'Accumulators',Y);tx(522,48,amd?'Output addresses':'Reorder in shared memory',G);tx(858,48,'Global memory',Y)
 matrix(186,195,C,Y,()=>true,65);matrix(858,195,C,Y,()=>m===1,65)
 if(!amd){
 edge(272,195,435,195);edge(609,195,772,195)
 matrix(522,195,C,Y,()=>r===1,65)
 move(186,195,522,195,r,C,Y,65);move(522,195,858,195,m,C,Y,65)
 tx(518,311,'The layout changes. Each value keeps its place in the product.',G,19)
 }else{
 edge(272,195,772,195);move(186,195,858,195,m,C,Y,65)
 if(v>.5){tx(514,292,'A100     [ 11, 17 ]    [ 25, 39 ]',W,22);tx(514,335,'MI300X   [ 11, 17 ]    [ 25, 39 ]',Y,22)}
 }
 tx(185,92,amd?'Wavefront':'Warp',G,18)
 foot=amd?'This layout lets the lanes store their results directly.':'Reordering lets neighbors write adjacent addresses.'
 }
 if(s===10){
 each(2,j=>{let x=255+520*j;tx(x,39,j?'AMD  ·  CU':'NVIDIA  ·  SM',W,24)
 lanes(x,107,j?64:32,v>.78?1:.55)
 tag(x,179,390,(j?'Wave':'Warp')+' 0   ·   '+(v<.78?'Waiting':'Ready for 11'),v<.78?Y:M,20)
 tag(x,250,390,(j?'Wave':'Warp')+' 1   ·   '+(v<.49?'Ready':v<.78?'Other tile':'Issued'),v>.49&&v<.78?M:K,20)
 if(v>.48){let y=v<.78?250:179;edge(x-245,y,x-201,y,Y)}
 tx(x,327,'Scheduler → '+(v<.48?'find work':v<.78?'group 1':'group 0'),G,20)})
 foot='The scheduler can cover a wait only if another group has work ready.'
 }
 if(s===11){
 tx(165,42,'Example',G,19);tx(510,42,'Top left entry',G,19);tx(846,42,'Where do they meet?',Y,19)
 each(4,j=>{let y=101+j*73,r=q(.02+.22*j,.14)
 tag(159,y,271,['NVIDIA · Warp','AMD · Wavefront','MTIA · two PEs','TPU · two cells'][j],r?j<2?M:B:K,19)
 tx(503,y,['1 × 3 + 2 × 4','1 × 3 + 2 × 4','3  +  8','3  ↓  +  2 × 4'][j]+(r===1?'  = 11':''),r===1?Y:W,22)
 if(r===1)tx(850,y,['MMA accumulator','MFMA accumulator','Reduction across PEs','Next cell down'][j],W,20)
 else fly(631,y,743,y,r,11,Y)})
 foot='Same output in every case. Talk 2 traces the last two paths.'
 }
 tx(515,394,foot,Y,19)
 return out
