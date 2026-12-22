panelTitles(s===5?'Generate an item code':'Score three ads','Generate three tokens')
 each(2,j=>{
 let x=245+510*j,chain=j||s===5,change=s===4&&v>(j?.53:.14)
 tag(x,101,330,j?s>1||s===1&&(v>.48)?'Prompt → KV cache':'Prompt':s?'Cached user + fresh signals':'User history',s?j?B:M:K)
 each(3,r=>{let X=x-147+r*147,show=chain?(j?s>3||s===3&&v>.07+r*.31:v>.09+r*.3):s>2||s===2&&v>.25
 if(!chain||!r)wire(x,125,X,207,s===(j?3:2)?q(.01,.28):1,j?B:M)
 else wire(X-85,230,X-62,230,s===(j?3:5)?q(r*.31-.13,.19):1,B)
 let label=chain?show?j?(change?['They','Recheck','Recheck']:['I','like','basketball'])[r]:['A','17','C'][r]:'?':['Shoes','Hotel','Coffee'][r]
 tag(X,231,121,label,show?change&&(j||!r)?Y:j?B:M:K)
 tx(X,286,chain?'Step '+(r+1)+' ':show?[change?'0.10':'0.89','0.76','0.35'][r]:'Pending',G,19)
 if(chain&&r)tx(X-73,198,'→',Y,23)
 })
 })
 tx(500,340,['Does the second output need the first?','The left saves a user representation. The right saves keys and values.','Illustrative scores. No branch reads another score.','Each new token joins the input for the next step.','The ranking changes on the left. The right needs new probabilities.','Generating an item code can introduce the same dependency.'][s],Y,20)
return out;
