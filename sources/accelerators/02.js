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
 if(s<2){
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
 }else{
 each(4,j=>{let x=166+j%2*344,y=285+Math.floor(j/2)*53
 let a=A[2*Math.floor(j/2)+k],b=F[2*k+j%2]
 if(v-k*.48>.085+j*.075)tx(x,y,a+' × '+b+' = '+a*b,Y,24)})
 tx(854,309,'C = tile 1 + tile 2',G,19)
 foot=k?'Term 2    Column 2 of A × row 2 of B':'Term 1    Column 1 of A × row 1 of B'
 }}
 if(s>=2&&s<=5){
 tx(94,31,s===5?'HBM · output':'HBM · input',G,18)
 tx(331,31,'Local store',G,18);tx(559,31,'Dot product engine',G,18);tx(780,31,'Partial sums',Y,18);tx(952,31,s<5?'Output C':'Sum → C',Y,19)
 each(2,k=>{
 let y=127+170*k,L=k?Q:P,inputs=[A[k],A[2+k],F[2*k],F[2*k+1]]
 rect(530,y,644,150,'var(--panel)');tx(246,y,'PE '+(k+1),W,17)
 if(s!==5){matrix(94,y,inputs,j=>j<2?M:B,()=>true,45);edge(150,y,199,y);tx(174,y-24,'DMA',G,15)}
 let r=s===2?q(.46+.2*k,.24):1
 each(4,j=>{
 let x=309+j%2*48,z=y-23+Math.floor(j/2)*46,col=j<2?M:B
 cell(x,z,r===1?inputs[j]:'·',r===1?col:K,42)
 fly(69+j%2*51,y-22+Math.floor(j/2)*44,x,z,r,inputs[j],col)
 })
 let prog=s>3+k?1:s===3+k?v:0
 let phase=Math.min(3,Math.floor(prog*4)),f=prog*4-phase
 let l=inputs[Math.floor(phase/2)],b=inputs[2+phase%2]
 edge(387,y,438,y);edge(671,y,707,y)
 if(prog===0)tx(556,y,r===1?'Ready':'Waiting',G,18)
 else if(prog===1)tx(556,y,'Tile complete',G,18)
 else{
 let rr=cl(f/.32)
 if(rr===1){cell(473,y,l,M);cell(564,y,b,B);tx(518,y,'×');tx(607,y,'=');if(f>.5)tx(643,y,l*b,Y,23)}
 fly(309+Math.floor(phase/2)*48,y-23,473,y,rr,l,M)
 fly(309+phase%2*48,y+23,564,y,rr,b,B)
 fly(643,y,753+phase%2*53,y-23+Math.floor(phase/2)*46,cl((f-.55)/.35),l*b,Y)
 tx(557,y+51,'Step '+(phase+1)+' of 4',G,16)
 }
 matrix(780,y,L,Y,j=>prog*4>=j+.90,47)
 })
 if(s<5){
 matrix(952,209,C,Y,()=>false,42)
 foot=['DMA copies the inputs. The engine has yet to multiply them.','PE 1 uses 3 and 5 twice, first with 1 and then with 3.','PE 2 computes the other tile. The two engines can run in parallel.'][s-2]
 }else{
 let r=q(.09,.33)
 each(4,j=>fly(753+j%2*53,274+Math.floor(j/2)*46,753+j%2*53,104+Math.floor(j/2)*46,r,Q[j],Y,39))
 edge(851,127,889,127,Y)
 let p=cl((v-.46)/.38)
 matrix(952,127,C,Y,j=>p*4>=j+.55,44)
 each(4,j=>{if(v>.42)tx(951,211+37*j,P[j]+' + '+Q[j]+' = '+(p*4>=j+.55?C[j]:'?'),p*4>=j+.55?Y:G,18)})
 matrix(96,207,C,Y,j=>v>=.96,49)
 each(4,j=>fly(927+j%2*50,105+Math.floor(j/2)*44,69+j%2*55,183+Math.floor(j/2)*48,q(.84,.12),C[j],Y))
 foot=v<.42?'PE 2 sends its partial sums to PE 1 over the interconnect.':v<.84?'The reduction engine adds matching entries from the two tiles.':'The final output goes back to HBM.'
 }}
 if(s>=6&&s<=10){
 let beat=s-6
 tx(117,27,'A in HBM',M,19);matrix(117,99,A,j=>beat&&Math.floor(j/2)+j%2+1===beat?M:K,()=>true,46)
 tx(117,199,'B in HBM',B,19);matrix(117,268,F,B,()=>true,46)
 tx(502,27,'TensorCore  /  MXU  ·  2 × 2 example',W,20)
 tx(896,29,'Output C',Y)
 let x=j=>390+219*(j%2),y=j=>113+158*Math.floor(j/2)
 let entries=[]
 each(4,j=>{
 let row=j>>1,col=j%2,i=beat-1-row-col
 let active=i>=0&&i<2,loaded=beat||v>.79
 rect(x(j),y(j),168,110,active?'var(--blue-soft)':'var(--fill)')
 tag(x(j),y(j)-26,112,loaded?'Weight '+F[j]:'Loading',loaded?B:K,18,32)
 if(!beat)fly(91+col*52,245+row*45,x(j),y(j)-26,q(.39,.4),F[j],B)
 if(active){
 let input=A[2*i+row],prev=row?P[2*i+col]:0,acc=input*F[j]+prev
 entries.push({j,input,prev,acc,index:2*i+col})
 tx(x(j),y(j)+11,v>.23?input+' × '+F[j]+' + '+prev:'Arriving',M,19)
 tx(x(j),y(j)+36,v>.37?'= '+acc:'…',Y,20)
 }else tx(x(j),y(j)+20,beat?'Idle':'Cell',G,17)
 })
 each(2,j=>{edge(231,y(j*2),299,y(j*2),M);edge(478,y(j*2),520,y(j*2),M);edge(x(j),173,x(j),212,Y)})
 let p=q(.025,.22)
 if(beat>0&&beat<=3)each(2,k=>{let i=beat-1-k;if(i>=0&&i<2&&p===0)cell(222,y(k*2),A[2*i+k],M,36)})
 entries.forEach(({j,input,prev,acc,index})=>{
 fly(j%2?x(j-1):222,y(j),x(j)-44,y(j)+9,p,input,M,34)
 if(j>=2){fly(x(j),y(j-2)+36,x(j),y(j)+9,p,prev,Y,34)
 fly(x(j),y(j)+36,862+index%2*68,102+(index>>1)*59,q(.4,.2),acc,Y,40)}
 })
 matrix(896,132,C,Y,j=>beat>2+(j>>1)+j%2||beat===2+(j>>1)+j%2&&v>=.6,62)
 tx(895,234,beat?'Beat '+beat+' ':'Load weights',W,23)
 tx(895,277,'→ Input right',M,19);tx(895,311,'↓ Sum down',Y,19)
 tx(115,346,'Weights stay put',B,18)
 foot=['Load the weights first. Each beat illustrates one logical step.','Top left    1 × 3 + 0 = 3. Next, 1 moves right and 3 moves down.','Lower left    2 × 4 + 3 = 11. The top row holds 9 and 5.','Lower left    4 × 4 + 9 = 25       Lower right    2 × 6 + 5 = 17','Lower right    4 × 6 + 15 = 39. All four outputs are ready.'][beat]
 }
 if(s===11){
 each(2,j=>{let x=252+j*510;tx(x,34,j?'TPU  ·  Down the array':'MTIA  ·  Across two PEs',j?B:M,23)
 tag(x-112,111,174,j?'Top   1 × 3':'PE 1   1 × 3',M);tag(x+112,111,174,j?'Bottom   2 × 4':'PE 2   2 × 4',B)
 let r=q(j*.45,.24)
 each(2,m=>{edge(x-112+m*224,139,x-48+96*m,181);fly(x-112+m*224,139,x-48+96*m,181,r,m?8:3,Y)})
 tag(x,213,240,r===1?'3 + 8 = 11':'Waiting',r===1?Y:K)
 matrix(x,312,C,Y,()=>r===1,45)})
 foot='Eight products, four outputs. These beats do not measure chip performance.'
 }
 tx(515,397,foot,Y,20)
 return out
