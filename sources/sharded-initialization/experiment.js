$('intro').textContent='[[Does a sharded layer get the same random weights as one built on a single GPU, and does the next layer start in the right place? Set the shard lengths to move the cuts across eight weights, then switch on the two fixes. Each letter is one draw in the reference sequence. Try fixing this layer while the next one still starts in the wrong place.|移动八个权重之间的分界线。字母表示参考序列中的抽样位置。试试让这一层保持一致，却让下一层跑偏。]]';
slider('first','[[First shard length|第一片长度]]',1,6,3);
pick('count','[[Number of shards|分片数]]',['2','3']);
slider('second','[[Second shard length|第二片长度]]',1,4,2);
check('global','[[Draw by each weight’s place in the full layer|按权重的全局位置抽样]]');
check('advance','[[Start the next layer after all eight draws|按完整层长度推进下一层起点]]');
function run(){
 const a=read('first'),three=!!read('count'),g=read('global'),full=read('advance');
 const el=$('second');el.max=7-a;$('out-second').textContent=el.value;el.closest('.field').hidden=!three;
 const b=read('second'),sizes=three?[a,b,8-a-b]:[a,8-a],letters='ABCDEFGHI';
 let vals=[],owners=[];sizes.forEach((k,i)=>{for(let j=0;j<k;j++){vals.push(g?vals.length:j);owners.push(i+1)}});
 const same=vals.filter((v,i)=>v===i).length,ok=same===8&&full;
 status(same+' / 8',ok?'[[Both match|两项都对齐]]':g?'[[Next draw differs|下一层起点不同]]':'[[Repeated draws|抽样位置重复]]',ok);
 show(cap('[[Single worker|单卡参考]]')+grid(8,vals.map((v,i)=>[letters[i],'blue']))+cap('[[Shard lengths|分片长度]]　'+sizes.join(' + '))+
 grid(8,vals.map((v,i)=>[letters[v]+'<small>◆'+owners[i]+'</small>',v===i?'green':'orange']))+
 steps([['[[First worker’s next draw|第一张卡下一次抽样]]',letters[full?8:a]+' / I',full?'green':'orange']]),
 '[[The number after each diamond is the worker. This toy generator uses one draw per weight. |菱形后的数字是卡的编号。本例每个权重消耗一次抽样。]]'+(ok?'[[Try another cut. The weights and the next layer’s start no longer depend on where you cut.|再换个切法。现在权重序列和下一层起点都不受分片影响。]]':g?'[[The first worker counted only its own draws, so the next layer would reuse one. Move the stream on by all eight positions.|第一张卡只数了本地抽样。还得按整层的八个位置推进。]]':'[[Each shard restarted at A. Start each one after all the draws of the shards before it.|每片都从 A 重新开始。把前面所有分片的长度相加，才能得到本片的偏移。]]'));
}
