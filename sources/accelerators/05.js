if(s<4){
 let comp=s===3?90:61,comm=100-comp,f=s<2?0:q(s===3?.42:.03,.39),after=comm/(1+2.9*f)
 tx(500,41,s?'Example timings  ·  No overlap':'Meta measurement  ·  40 accelerators  ·  150B recommender',G)
 if(!s){tag(280,164,382,'Compute time unknown',K,24,92);tag(714,164,405,'3.9× faster communication',B,26,92);tx(500,278,(v>.48)?'Whole step speedup  =  ?':'Watch the blue segment',Y,27)}
 else{each(2,j=>{let y=128+j*126,C=j?after:comm
 tx(103,y,j?'Faster':'Baseline',G)
 if(s===1&&j){tag(514,y,688,"What if only communication gets faster?",K,22,62);return}
 rect(513,y,680,56,K);rect(173+comp*3.4,y,comp*6.8,56,M)
 tx(173+comp*3.4,y,'Compute  '+comp+' ms',D)
 rect(173+comp*6.8+C*3.4,y,C*6.8,56,B)
 tx(760,y-47,'Communication  '+Number(C.toFixed(1))+' ms',B,19);tx(920,y,Number((C+comp).toFixed(1))+' ms',W,20)

 })}
 tx(500,339,s===1?'61 ms of compute + 39 ms of communication = 100 ms':s?'Step speedup  =  100 ÷ '+Number((comp+after).toFixed(1))+'  ≈  '+(100/(comp+after)).toFixed(2)+'×':'Box widths do not represent measured times.',Y)}
 else if(s===4){tx(500,43,'From a single step to the full training run',W,25);each(7,j=>{let x=107+j*131;rect(x,137,119,63,K);if(v>j*.045){if(j===3)tag(x,137,119,'Recover',Y,20,63);else{rect(x-13,137,88,63,M);rect(x+44,137,22,63,B);tx(x-13,137,'Work',D,19)}}});tx(500,208,'Illustrative timeline with computation, communication and recovery',G,19);if((v>.48))tag(500,273,820,'PaLM 540B   ·   6,144 TPU v4 chips   ·   Two pods',B);tx(500,340,'Compare time to reach the same quality target.',Y)}
 else{panelTitles('What Meta reported','A fair pretraining test');each(3,j=>{tag(245,113+76*j,425,['MTIA 300 trains recommenders','450 and 500 prioritize inference','One communication benchmark'][j],v>j*.12?M:K,20);tag(755,113+76*j,426,['Same model, data and quality','Throughput and scaling efficiency','Include recovery time and cost'][j],v>.47+j*.15?B:K,20)});tx(500,341,'We still need comparable training runs to identify the bottleneck.',Y)}

return out;
