panelTitles('Ad click prediction','Next token prediction')
 each(2,j=>{let x=245+j*510,col=j?B:M
 tx(x,87,j?'I  like  playing  ____':'Basketball video + shoe ad',W)
 if(s===5&&!j){tag(133,165,186,'Local video',M);tag(356,165,189,(v>.48)?'Remote ad':'Local ad',(v>.48)?Y:M);if((v>.48)){wire(226,165,262,165,v*8%1,Y);tx(240,220,'Request → vector → gradient back',Y,18)}}
 else{each(12,r=>rect(x-181.5+33*r,143,27,37,s>0&&((j?[1,4,6]:[2,9]).includes(r))&&(s>1||v>j*.44)?s===4&&(v>.48)?Y:col:K));tx(x,183,j?'Token table (detail)':'Item table (detail)',G,16)}
 if(s!==5||j){tag(x,225,390,s===4?'↑  Gradients through the layers':'Attention → Feedforward',s>=2&&(s!==2||v>.12)?col:K)}
 tag(x,289,390,s<3?'Answer hidden':j?(s>3||(v>.48)?'Basketball 20%   ·   Correct token':'Basketball 20%'):(s>3||v>.14?'Click 40%   ·   User clicked':'Click 40%'),s>=3?Y:K,20)
 if(s===4)wire(x+209,269,x+209,142,q(0,.95),Y)})
 tx(500,343,['Make the predictions, then uncover the labels.','Each colored cell represents a row we read.','Both sides use attention and matrix products.','Example probabilities. Each model measures its own error.','The highlighted rows were read. Assume sparse updates on the left.','Move a single row and the communication path changes.'][s],Y,20)

return out;
