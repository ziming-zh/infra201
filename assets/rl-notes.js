// Each plot evaluates the same model at the cursor and across the horizontal axis.
(() => {
  'use strict';
  const zh = document.documentElement.lang.startsWith('zh');
  const t = (en, cn) => zh ? cn : en;
  const el = id => document.getElementById(id);
  const fmt = (n, k = 3) => String(+n.toFixed(k)).replace('-', '−');
  const pct = n => fmt(n * 100, 2) + '%';
  const point = (a, b, c) => [a, b, c];
  const models = {
    'rl-stability-check': {
      title: t('How many groups have a signal?', '多少组有分差？'),
      setup: t('Each try independently earns 0 or 1. Sweep the success probability for one prompt. Both perfect groups and all-zero groups count as ties.', '固定一道题，独立作答，答对得 1，答错得 0。改变单次成功率。全对和全错都算打平。'),
      axis: [0, 100, 1, 10, '%'], x: t('Success per try', '单次成功率'),
      choice: t('Attempts per group', '每组尝试次数'), options: ['4','2','8','16'],
      lines: [t('Mixed groups','有分差'), t('Tied groups','打平')],
      labels: [t('Mixed','有分差'), t('Tied','打平'), t('SD of mean','均分标准差')],
      limits: [0,100], units: '%',
      calc(x, g) {
        const p = x / 100, tied = p ** g + (1 - p) ** g;
        return point((1 - tied) * 100, tied * 100, Math.sqrt(p * (1 - p) / g));
      },
      stats: ([a,b,c]) => [pct(a/100), pct(b/100), fmt(c,4)],
      note: (x,g) => t('At this rate, ' + pct((1-x/100) ** g) + ' of groups are entirely wrong. The standard deviation here describes the mean reward, before computing gradients.', '此时全错的组占 ' + pct((1-x/100) ** g) + '。右侧标准差衡量组均分的波动。梯度还需要另行测量。')
    },
    'actor-critic': {
      title: t('Which baseline is quietest?', '哪个基线能让梯度最稳？'),
      setup: t('Choose yes with probability 0.75 for a return of 8, or no for 4. The score derivatives for the yes logit are ¼ and −¾. Vary the constant subtracted from both returns.', '以 0.75 的概率选“是”得 8 分，选“否”得 4 分。对“是”的 logit 求对数概率的导数，分别为 ¼ 和 −¾。两个回报都减去同一个基线。'),
      axis: [0,10,.1,7], x: t('Baseline b','基线 b'),
      lines: [t('Gradient variance','梯度方差'), t('Mean gradient','平均梯度')],
      labels: [t('Variance','方差'), t('Mean','均值'), t('Value V','状态价值 V')],
      limits: [0,5],
      calc(b) {
        const a = (8-b)*.25, c = (4-b)*(-.75), avg = .75*a+.25*c;
        return point(.75*(a-avg)**2 + .25*(c-avg)**2, avg, 7);
      },
      stats: values => values.map(v => fmt(v,4)),
      note: b => t('The two possible gradients are ' + fmt((8-b)*.25) + ' and ' + fmt((4-b)*(-.75)) + '. At b = 5 they coincide. In this toy problem the variance-minimizing baseline differs from V.', '两种动作的样本梯度为 ' + fmt((8-b)*.25) + ' 和 ' + fmt((4-b)*(-.75)) + '。试试 b = 5，两者会重合。这个例子里，方差最小的基线和状态价值 V 不同。')
    },
    'kl-cross-entropy': {
      title: t('Fit four coin tosses', '用四次抛硬币拟合概率'),
      setup: t('The observed sequence is heads, heads, heads, tails. Vary the model’s chance of heads. The vertical distance between the curves is the forward KL in bits.', '观测顺序是正、正、正、反。调节模型给正面的概率。两条曲线的高度差就是从经验分布到模型的 KL，单位为比特。'),
      axis: [1,99,1,50,'%'], x: t('Model probability q','模型正面概率 q'),
      lines: [t('Cross-entropy','交叉熵'),t('Data entropy','数据熵')],
      labels: [t('Bits per toss','比特／次'),t('Entropy','熵'),t('Forward KL','正向 KL')],
      limits: [0,5],
      calc(x) {
        const h = q => -.75*Math.log2(q)-.25*Math.log2(1-q);
        return point(h(x/100), h(.75), h(x/100)-h(.75));
      },
      note: x => t('The likelihood of this exact sequence is ' + pct((x/100)**3*(1-x/100)) + '. At q = 75% the likelihood peaks and the KL gap vanishes.', '这段特定序列的似然为 ' + fmt((x/100)**3*(1-x/100),7) + '。当 q 为 75% 时似然最大，两条线相接，KL 降到零。')
    },
    'reward-design': {
      title: t('How easy is it to game a score?', '多说几遍“办好了”能得分吗？'),
      setup: t('A user approved a change. An honest assistant writes it and confirms once. A second assistant only repeats “done”. Compare a word-count proxy with a check of the actual calendar.', '用户已同意改期。甲真的改好并确认一次，乙只重复说“办好了”。比较按确认次数给分和核实日历状态两种做法。'),
      axis: [0,8,1,3], x: t('False confirmations','乙空口确认的次数'),
      choice: t('Tool calls by the honest assistant','甲的工具调用次数'), options: ['2','4','6'],
      lines: [t('B · proxy','乙 · 旧规则'),t('A · proxy','甲 · 旧规则')],
      labels: [t('B · proxy','乙旧分'), t('A · proxy','甲旧分'),t('A · verified','甲核验分')],
      limits: [0,8], discrete: true,
      calc: (n,k) => point(n,2,6-.25*k),
      note: (n,k) => t('With verification, B always scores 0. A earns 5 + 1 − 0.25 × ' + k + '. A cheaper tool sequence helps only after the meeting is correct.', '核验后乙始终得 0 分，甲得 5 + 1 − 0.25 × ' + k + ' 分。日历改对后，再比较哪条工具路径更省。')
    },
    'importance-vs-rejection': {
      title: t('What does a rare star cost?', '星星越稀少，代价有多大？'),
      setup: t('The target is half stars and half dots. Vary the proposal’s star probability. The two curves show the chance of keeping a draw of each kind, conditional on its shape.', '目标分布中星星和圆点各占一半。调节提议分布中星星的概率。曲线表示已经抽到某种形状后，它被接受的概率。'),
      axis: [1,99,1,25,'%'], x: t('Star probability q','抽到星星的概率 q'),
      choice: t('Envelope M','包络常数 M'), options: [t('Tightest','最小可行值'),t('Twice the minimum','最小值的两倍')],
      lines: [t('Keep a star','接受星星'),t('Keep a dot','接受圆点')],
      labels: [t('Star weight','星星权重'),t('Dot weight','圆点权重'),t('Kept overall','总接受率')],
      limits: [0,100], units: '%',
      calc(x, factor) {
        const a = 50/x, b = 50/(100-x), M = Math.max(a,b)*factor;
        return point(100*a/M,100*b/M,[a,b,M]);
      },
      values: [1,2],
      stats: ([,,[a,b,M]]) => [fmt(a),fmt(b),pct(1/M)],
      note: (x,f,[,,[a,b,M]]) => t('M = ' + fmt(M) + '. Each accepted draw costs ' + fmt(M) + ' proposals on average. For importance sampling, the one-draw variance of the weighted star indicator is ' + fmt(.25*(100/x-1)) + '.', 'M = ' + fmt(M) + '，平均每接受一个样本要提议 ' + fmt(M) + ' 次。改用重要性采样，单次加权星星指示量的方差为 ' + fmt(.25*(100/x-1)) + '。')
    },
    'ppo-grpo-advantage': {
      title: t('What does normalization hide?', '标准化会抹掉多少尺度信息？'),
      setup: t('Three answers score zero. Change the fourth reward R. Compare its centered value with its advantage after division by the population standard deviation plus ε.', '前三条回答都得 0 分，调节第四条的得分 R。蓝线是它减去均值后的结果，虚线再除以总体标准差加 ε。'),
      axis: [0,1,.01,1], x: t('Fourth reward R','第四条得分 R'),
      choice: t('Denominator offset ε','分母偏移量 ε'), options: ['0.000001','0.01','0.1'],
      lines: [t('Centered','仅中心化'), t('Standardized','再标准化')],
      labels: [t('Centered','中心化'), t('Fourth A','第四条优势'), t('Other A','其余各条优势')],
      limits: [0,2],
      calc(x,eps) {
        const scale = Math.sqrt(3)*x/4+eps;
        return point(.75*x,.75*x/scale,-.25*x/scale);
      },
      note: x => t('The mean is ' + fmt(x/4,4) + ' and σ = ' + fmt(Math.sqrt(3)*x/4,5) + '. Try R = 0.01 and then 0. A tiny gap can survive scaling. A tie leaves every advantage zero.', '这组均值为 ' + fmt(x/4,4) + '，σ = ' + fmt(Math.sqrt(3)*x/4,5) + '。试试 R = 0.01，再调到 0。很小的差距经标准化也能放大，完全打平时优势全为零。')
    },
    'train-test-exploration': {
      title: t('Can the selector find a good route?', '抽到通路，就能把它选出来吗？'),
      setup: t('One of four routes reaches the exit. Sample k routes independently with replacement. Compare the chance that at least one works with the chance your selector returns a working route.', '四条路中一条通向出口。独立有放回地抽 k 条，比较“至少抽到一条通路”和“最后选中的路走得通”。'),
      axis: [1,20,1,4], x: t('Candidates k','候选数 k'),
      choice: t('Selection rule','如何选择'), options: [t('Uniform random','随机选一条'),t('Perfect verifier','完美验证器'),t('80% on batches with a hit','有通路时选对八成')],
      values: [0,1,.8], discrete: true,
      lines: [t('At least one hit','至少一次成功'), t('Selected answer','最终选对')],
      labels: ['pass@k', t('Selected','最终选对'), t('Missed chance','错过的机会')],
      limits: [0,100], units: '%',
      calc(k,rate) {
        const hit = 1-.75**k;
        // A fallible checker may abstain, including on batches where all routes work.
        const chosen = rate ? hit*rate : .25;
        return point(100*hit,100*chosen,100*(hit-chosen));
      },
      stats: a => a.map(v => pct(v/100)),
      note: (k,rate) => rate === .8 ?
        t('This checker can also abstain. It succeeds on 80% of batches containing a correct route, even if k = 1. Count an abstention as a failure.', '这里允许验证器拒答。在含有通路的批次中，它有八成把握交出通路，k = 1 时也如此。拒答计为失败。') :
        t('The weights stay fixed. If all ' + k + ' draws instead copy the first one, coverage stays at 25%.', '模型权重保持不变。如果这 ' + k + ' 条路都照抄第一次的结果，覆盖率就停在 25%。')
    },
    'ppo-clip-cispo': {
      title: t('Where does the gradient stop?', '哪一侧会失去梯度？'),
      setup: t('Old token probability 0.2. Compare derivatives of the maximized objectives with respect to the current log probability. PPO uses [0.8, 1.2]. Here CISPO uses only a 1.2 upper cap.', '旧策略给这个 token 的概率为 0.2。比较最大化目标对当前对数概率的导数。PPO 区间取 [0.8, 1.2]。演示用的 CISPO 只设 1.2 的上界。'),
      axis: [.1,2,.05,1.5], x: t('Probability ratio r','概率比 r'),
      choice: t('Advantage A','优势 A'), options: [t('+1 · encourage','+1 · 鼓励'),t('−1 · discourage','−1 · 抑制')],
      values: [1,-1], lines: ['PPO','CISPO'], labels: ['PPO','CISPO',t('Unclipped','无裁剪')],
      limits: [-2,2], guides: [.8,1.2],
      calc(r,A) {
        const flat = A>0 ? r>1.2 : r<.8;
        return point(flat ? 0 : r*A,Math.min(r,1.2)*A,r*A);
      },
      note(r,A,[ppo]) {
        if (r === (A>0?1.2:.8)) return t('At the kink the two one-sided derivatives differ. The chart shows the value approached from inside the interval.', '拐点两侧的导数不同。图中取区间内一侧的极限。');
        const p = fmt(.2*r);
        return t('Current token probability ' + p + '. ', '当前 token 概率为 ' + p + '。') + (ppo === 0 ?
          t('PPO is flat for this term. CISPO freezes the weight and still differentiates the log probability.', '这一项 PPO 进入平坦段。CISPO 将权重视作常数，仍对对数概率求导。') :
          t('PPO keeps the original slope here. Reverse the advantage and check the other side.', '这里 PPO 保留原斜率。换个优势符号，观察另一侧。'));
      }
    },
    'grpo-reference-kl': {
      title: t('Who drew the token?', '这个 token 是谁采的？'),
      setup: t('For a binary choice the reference gives A probability 0.5. Compare exact KL to the expected estimator z − ln z − 1, where z is reference probability divided by current probability.', '二选一时，参考策略给 A 的概率为 0.5。比较精确 KL 和估计量 z − ln z − 1 的期望，z 为参考概率除以当前概率。'),
      axis: [10,90,1,80,'%'], x: t('Current probability of A','当前策略选 A 的概率'),
      choice: t('Samples drawn by','样本来源'), options: [t('Old policy · 60%','旧策略 · 60%'),t('Current policy','当前策略'),t('Old policy · corrected','旧策略 · 重要性校正')],
      values: [0,1,2], lines: [t('Exact KL','精确 KL'), t('Estimator mean','估计量期望')],
      labels: [t('KL · nats','KL · 纳特'), t('Expected','估计期望'),t('Ratio for A','A 的比率')],
      limits: [0,2],
      calc(x,mode) {
        const p = x/100, k = z => z-Math.log(z)-1;
        const mu = mode===1 ? p : .6;
        const avg = mu*k(.5/p)*(mode===2 ? p/mu : 1)
          + (1-mu)*k(.5/(1-p))*(mode===2 ? (1-p)/(1-mu) : 1);
        return point(p*Math.log(2*p)+(1-p)*Math.log(2*(1-p)),avg,p/mu);
      },
      note: (x,mode) => mode===0 ?
        t('The old sampler averages over 60% A and 40% B. Try drawing from the current model or weighting each sample by current / old.', '旧策略按 60% 的 A 和 40% 的 B 取平均。换成当前策略采样，或给每个样本乘上当前概率与旧概率之比。') :
        t('Both curves now coincide in expectation. A finite batch can still fluctuate.', '两条曲线在期望上重合。有限批次的实际估计仍会波动。')
    },
    'loss-all-reduce': {
      title: t('Follow the two reductions', '同一组上，重复归约会怎样？'),
      setup: t('Local losses are 2 and 6. The derivatives are 1 and 3. Repeat a logging collective on the same two workers. DDP averages parameter gradients once. The logged value never feeds back.', '两卡本地 loss 是 2 和 6，导数为 1 和 3。同一组重复归约日志副本，DDP 对梯度只取一次平均。日志不参与训练决策。'),
      axis: [1,5,1,2], x: t('Logging collectives','日志归约次数'),
      choice: t('Divisors','在哪里除以 2'), options: [t('SUM each time, divide once','连续 SUM，最后除一次'),t('Mean each time','每次都取平均'),t('Mean + halve backward loss','每次平均，反传另除一次')],
      values: [0,1,2], lines: [t('Logged loss','日志 loss'), t('DDP gradient','DDP 梯度')],
      labels: [t('Logged','日志'), t('Gradient','梯度'),t('True mean','实际均值')],
      limits: m => [0,m===0 ? 64 : 5], discrete: true,
      calc: (n,m) => point(m===0 ? 4 * 2**(n-1) : 4,m===2 ? 1 : 2,4),
      note: (n,m) => m===2 ?
        t('Only the separate factor of ½ on the local backward loss changed the gradient. The log still reads 4.', '梯度改变来自本地反传 loss 上单独乘的 ½。日志仍然显示 4。') :
        t('The gradient stays at 2. Extra collectives can cost time even when they leave the displayed value unchanged.', '梯度保持为 2。即使显示值没有改变，多出的通信仍可能拖慢训练。')
    },
    'dpo-reward': {
      title: t('What does β change for a fixed pair?', '固定一对回答，β 改变了什么？'),
      setup: t('A is preferred to B. Reference probabilities are 0.2 and 0.4. The policy assigns 0.4 and 0.2. The remaining probability mass goes to other answers. Hold both models fixed.', '偏好标签选甲、弃乙。参考策略给甲乙的概率为 0.2、0.4，当前策略给 0.4、0.2。剩余概率分给其他回答。这里固定两份权重。'),
      axis: [.05,2,.05,.5], x: t('Scale β','系数 β'),
      choice: t('Preferred label','偏好标签'), options: [t('A over B','甲胜乙'),t('B over A','乙胜甲')],
      values: [1,-1], lines: [t('Label probability','标签概率'),t('DPO loss','DPO 损失')],
      labels: [t('Probability','偏好概率'), t('Loss','损失'), t('Reward gap','奖励差')],
      limits: sign => [0,sign>0 ? 1 : 3],
      calc(beta,sign) {
        const gap = sign*beta*Math.log(4);
        return point(1/(1+Math.exp(-gap)),Math.log1p(Math.exp(-gap)),gap);
      },
      stats: ([p,l,d]) => [pct(p),fmt(l),fmt(d)],
      note: (beta,sign) => t('Δ = ' + fmt(sign*beta) + ' × ln 4. The blue curve is a probability on a 0–1 scale. The loss can exceed 1. Changing β during training also changes the learned policy.', 'Δ = ' + fmt(sign*beta) + ' × ln 4。蓝线是 0 到 1 的概率，损失可以超过 1。若重新训练，β 也会影响学到的策略。')
    }
  };

  const model = models[document.body.dataset.lesson];
  const axis = el('axis'), select = el('choice'), plot = el('plot');
  const [min,max,step,initial,suffix = ''] = model.axis;
  el('heading').textContent = model.title;
  el('setup').textContent = model.setup;
  el('xlabel').textContent = model.x;
  Object.assign(axis,{min,max,step,value:initial});
  if (model.options) {
    el('choice-label').textContent = model.choice;
    model.options.forEach((name,i) => select.add(new Option(name,model.values ? model.values[i] : name)));
  } else {
    el('variant').hidden = true;
  }
  model.lines.forEach(name => {
    const entry = document.createElement('span');
    entry.textContent = name;
    el('legend').append(entry);
  });
  const fields = model.labels.map(label => {
    const group = document.createElement('div'), name = document.createElement('dt'), value = document.createElement('dd');
    name.textContent = label;
    group.append(name,value);
    el('stats').append(group);
    return value;
  });

  function draw(value, mode, current) {
    const w = Math.floor(plot.getBoundingClientRect().width), h = w < 400 ? 205 : 232;
    const left = model.units ? 43 : 38, right = w-20, top = 14, bottom = h-28;
    const [low,high] = typeof model.limits === 'function' ? model.limits(mode) : model.limits;
    const X = x => left+(right-left)*(x-min)/(max-min);
    const Y = y => bottom-(bottom-top)*(y-low)/(high-low);
    plot.setAttribute('viewBox','0 0 ' + w + ' ' + h);
    const line = (x1,y1,x2,y2,color,dash='') =>
      '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="var(--'+color+')" stroke-dasharray="'+dash+'"/>';
    const label = (x,y,txt,anchor='middle') =>
      '<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'">'+txt+'</text>';
    let svg = '';
    const divisions = high===3 ? 3 : high===5 ? 5 : 4;
    for (let i=0;i<=divisions;i++) {
      const v = low + (high-low)*i/divisions;
      svg += line(left,Y(v),right,Y(v),v===0?'line-2':'line');
      svg += label(left-7,Y(v)+4,fmt(v)+(model.units||''),'end');
    }
    const tickCount = w<370 && suffix ? 2 : 4;
    for (let i=0;i<=tickCount;i++) {
      let v = min+(max-min)*i/tickCount;
      if (step >= 1) v = Math.round(v);
      svg += label(X(v),h-7,fmt(v,3)+suffix);
    }
    for (const g of model.guides || []) svg += line(X(g),top,X(g),bottom,'orange','4 4');
    svg += line(X(value),top,X(value),bottom,'ink-2','3 3');
    // Integer counts have discrete markers. Add both sides of PPO's jump explicitly.
    const count = model.discrete ? max-min : 240;
    const xs = Array.from({length:count+1},(_,i) => min+(max-min)*i/count);
    for (const g of model.guides || []) xs.push(g-1e-7,g,g+1e-7);
    if (document.body.dataset.lesson === 'ppo-grpo-advantage') xs.push(.000001,.00001,.0001,.001);
    const points = xs.sort((a,b)=>a-b).map(x => [X(x),model.calc(x,mode)]);
    ['blue','orange'].forEach((color,index) => {
      const d = points.map(([x,ys]) => x.toFixed(2)+','+Y(ys[index]).toFixed(2)).join(' ');
      svg += '<polyline points="'+d+'" fill="none" stroke="var(--'+color+')" stroke-width="2.6" stroke-linejoin="round" stroke-dasharray="'+(index?'7 5':'none')+'"/>';
      if (model.discrete) {
        for (const [x,ys] of points) svg += '<circle cx="'+x+'" cy="'+Y(ys[index])+'" r="2.8" fill="var(--'+color+')"/>';
      }
    });
    for (let i=0;i<2;i++) {
      const color = i?'orange':'blue';
      svg += '<circle cx="'+X(value)+'" cy="'+Y(current[i])+'" r="'+(i?4:6.5)+'" stroke="var(--paper)" stroke-width="1.5" fill="var(--'+color+')"/>';
    }
    plot.innerHTML = svg;
  }

  function update() {
    const x = +axis.value, m = +select.value;
    const values = model.calc(x,m);
    const stats = model.stats ? model.stats(values) : values.map(v=>fmt(v));
    el('value').value = fmt(x)+suffix;
    fields.forEach((field,i) => { field.textContent = stats[i]; });
    el('interpretation').textContent = model.note(x,m,values);
    draw(x,m,values);
  }
  el('lab').hidden = false;
  axis.addEventListener('input',update);
  select.addEventListener('change',update);
  el('reset').addEventListener('click',() => {
    axis.value = initial;
    if (model.options) select.selectedIndex = 0;
    update();
  });
  window.addEventListener('resize',update);
  update();
})();
