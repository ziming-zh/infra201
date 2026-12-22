function tx(x,y,text,color=W,size=22){out+='<text x="'+x+'" y="'+y+'" text-anchor="middle" dominant-baseline="central" font-size="'+size+'" font-weight="550" style="fill:'+color+'">'+text+'</text>'}
function rect(x,y,w,height,color=K){out+='<rect x="'+(x-w/2)+'" y="'+(y-height/2)+'" width="'+w+'" height="'+height+'" rx="'+Math.min(9,w/4,height/4)+'" fill="'+color+'"/>'}
function tag(x,y,w,str,color=K,z=21,height=47){rect(x,y,w,height,color);tx(x,y,str,color===K?W:D,Math.min(z,(w-10)/(String(str).length*.56)))}
const each=(m,f)=>Array.from({length:m},(_,j)=>f(j)),cl=x=>Math.max(0,Math.min(1,x)),q=(start,dur=.32)=>cl((v-start)/dur)
function wire(x,y,X,Y,r,col=M){out+='<path d="M'+x+' '+y+' L'+X+' '+Y+'" stroke="#47627b" stroke-width="3"/>';if(r>0&&r<1)rect(x+(X-x)*r,y+(Y-y)*r,15,15,col)}
function panelTitles(l,r){tx(245,42,l,M,24);tx(755,42,r,B,24);rect(500,174,2,275,'var(--line-2)')}
