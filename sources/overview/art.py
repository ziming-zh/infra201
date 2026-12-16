"""Original vector symbols for the field guide. Geometry is in local SVG units."""
import html
def stroke(d,c='currentColor',w=2,fill='none',extra=''):
    return f'<path d="{d}" stroke="{c}" stroke-width="{w}" fill="{fill}" stroke-linecap="round" stroke-linejoin="round" {extra}/>'
def text(x,y,v,size=15,c='var(--ink)',anchor='middle',font=''):
    return f'<text x="{x}" y="{y}" text-anchor="{anchor}" fill="{c}" font-size="{size}" font-weight="650" class="{font}">{html.escape(str(v))}</text>'
def rect(x,y,w,h,b='var(--face)',c='currentColor',r=3,sw=2):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{b}" stroke="{c}" stroke-width="{sw}"/>'
def dot(x,y,r=2.1,c='currentColor',cl=''):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}" class="{cl}"/>'
def group(s,x=0,y=0,scale=1,cl=''):
    return f'<g transform="translate({x} {y}) scale({scale})" class="{cl}">{s}</g>'
ink='var(--ink)'; fg='currentColor'; light='var(--face)'; paper='var(--paper)';alt='var(--accent2)'
def deck(x,y,w,h,t):
    return group(stroke(f'M{-w} 0L0 {-h} {w} 0 0 {h}Z',fg,2,light)+
        stroke(f'M{-w} 0v{t}L0 {t+h}v-{t}Z',fg,2,paper)+
        stroke(f'M0 {h}v{t}L{w} {t}V0Z',fg,2,'var(--side)'),x,y)
def rack(x,y,n):
    return group(''.join(deck(0,-14*i,40,14,12)+
        stroke(f'M-34 {5-14*i}l13 4.5',fg,2)+dot(-12,16-14*i,2,alt,'blink') for i in range(n)),x,y)
def file(x,y):
    return group(stroke('M-22 -27H9L22 -14V28H-22Z',fg,2.5,paper)+stroke('M9 -26V-14H21',fg,2)+
        stroke('M-13 -8H1M-13 0H13M-13 8H8M-13 16H10',fg,2.4),x,y)
def chip(x,y,s=1):
    return group(''.join(stroke(f'M{a} -29v-9M{a} 29v9M-29 {a}h-9M29 {a}h9',fg,3) for a in range(-20,21,10))+
        rect(-29,-29,58,58,light,fg,6)+rect(-20,-20,40,40,paper)+
        ''.join(rect(-15+i*11,-15+j*11,8,8,fg if i!=j else alt,'none',1) for i in range(3) for j in range(3)),x,y,s)
def symbol(k):
    # Object-specific construction keeps the silhouette distinct at small sizes.
    s=deck(0,13,76,27,9)+stroke('M-62 21l9 3m4 1.5 4 1.5',fg,1.5)+dot(50,27,2.4,alt,'blink')
    if k=='data':
        for y in [6,-12,-30]:
            s+=stroke(f'M-55 {y}v-15a32 10 0 0 1 64 0v15a32 10 0 0 1 -64 0Z',fg,2,light)+stroke(f'M-55 {y-15}a32 10 0 0 0 64 0',fg,2,paper)+dot(-43,y-3,2.4,fg,'blink')
        s+=file(31,-10)+stroke('M17 6h16',alt,3)
    if k=='train':
        s+=rack(-18,4,4)+chip(31,-6,.8)
    if k=='align':
        s+=stroke('M-42 -18A42 37 0 0 1 36 -36L31 -46M36 -36L23 -35M42 -19A42 37 0 0 1 -36 0L-30 10M-36 0L-23 0',fg,3.6)
        for a,b in [(-41,-19),(42,-19)]:
            s+=dot(a,b,9,fg)+dot(a,b,4,paper)
        s+=stroke('M0 -44L6 -27L24 -21L6 -15L0 2L-6 -15L-24 -21L-6 -27Z',fg,2.3,'var(--side)')+dot(0,-21,4,alt,'blink')
    if k=='release':
        s+=deck(-10,-31,43,17,38)+stroke('M-32 -40l43 17v17l-11 4v-18l-43 -16',fg,2,'var(--side)')
        s+=dot(30,0,23,fg)+dot(30,0,20,paper)+stroke('M19 0l8 8 15 -18',alt,4.5)
    if k=='serve':
        s+=rack(-21,5,4)+stroke('M9 -42Q9 -51 18 -51H53Q62 -51 62 -42V-15Q62 -6 53 -6H36L22 5V-6H18Q9 -6 9 -15Z',fg,2.6,paper)
        for a in [23,35,47]:s+=dot(a,-28,3.6,alt,'blink')
    if k=='observe':
        s+=rect(-15,-1,30,19,light)+rect(-38,11,76,7,paper)+rect(-54,-55,108,62,light,fg,7)
        s+=rect(-47,-48,94,48,paper,fg,3)+stroke('M-40 -23H-25L-15 -34L-4 -11L10 -41L20 -23H38',alt,3,extra='class="trace"')
        s+=dot(38,-23,3,alt,'blink')
    if k=='fleet':
        s+=rack(-26,1,3)+rack(23,9,4)
    if k=='runtime':
        for a,b in [(-42,-14),(0,-40),(41,-14),(0,12)]:
            s+=stroke(f'M{a} {b}L0 -14',fg,4)
        s+=stroke('M-42 -14L0 -40L41 -14L0 12Z',fg,2)
        for a,b in [(-42,-14),(0,-40),(41,-14),(0,12)]:
            s+=deck(a,b-9,21,9,13)+dot(a,b-9,4,alt,'blink')
    if k=='compute':
        s+=chip(0,-18,1.06)
    if k=='state':
        s+=deck(-14,-2,48,17,10)+deck(-14,-17,48,17,10)+deck(-14,-32,48,17,10)
        s+=dot(27,-6,26,fg)+dot(27,-6,23,paper)+stroke('M27 -22v16l12 6',alt,3.7)
        s+=stroke('M15 -32l9 -6 -2 11',fg,2,fg)
    return s
def route(d,groupid):
    return f'<g class="track" data-edge="{groupid}">'+stroke(d,'var(--line-2)',5)+stroke(d,'var(--paper)',2)+stroke(d,'var(--blue)',3,extra='class="dash"')+f'<circle r="5" fill="var(--orange)" class="travel"><animateMotion dur="2.8s" path="{d}" repeatCount="indefinite"/></circle></g>'
def tag(n,size,room):
    """A station's name tag: one line, 190 wide or as wide as the name needs up to the room in its row; a name that
    still doesn't fit goes on two lines, split at the space nearest the middle. Widths are estimated from the font."""
    est=lambda t:sum(size*(1.0 if ord(ch)>0x2e80 else .5) for ch in t)
    w=max(190,est(n)+26)
    if w<=room or ' ' not in n: return [n],min(w,room)
    cut=min((i for i,ch in enumerate(n) if ch==' '),key=lambda i:abs(i-len(n)/2))
    lines=[n[:cut],n[cut+1:]]
    return lines,min(room,max(190,max(est(l) for l in lines)+26))
def draw(nodes,z):
    svg='<svg class="plant" viewBox="0 0 900 573" xmlns="http://www.w3.org/2000/svg" aria-label="'+('AI 基础设施分工图' if z else 'AI infrastructure map')+'">'
    svg+='<defs><pattern id="paperdots" width="18" height="18" patternUnits="userSpaceOnUse"><circle r="1.15" cx="9" cy="9" fill="var(--grid)"/></pattern></defs><rect width="900" height="573" fill="url(#paperdots)"/>'
    svg+=text(30,35,'01   /   模型交付' if z else '01   /   MODEL DELIVERY',16,'var(--ink-2)','start','mono')
    svg+=text(30,403,'02   /   共用底座' if z else '02   /   SHARED SYSTEMS',16,'var(--ink-2)','start','mono')
    svg+=stroke('M27 375H873','var(--line-2)',1.2,extra='stroke-dasharray="4 5"')
    routes=['M223 135H365','M530 135H680','M815 135H842Q861 135 861 154V274Q861 300 835 300H812','M678 300H528','M370 300H222','M86 300H60Q39 300 39 279V158Q39 135 62 135H88','M186 490H288','M403 490H497','M610 490H712','M780 421V350']
    for k,r in enumerate(routes):svg+=route(r,k)
    for a,b,c in [(298,135,1),(600,135,1),(602,300,-1),(297,300,-1)]:
        svg+=group(stroke(f'M{-6*c} -6L{3*c} 0L{-6*c} 6','var(--ink-2)',2.7),a,b)
    svg+=stroke('M853 217l8 9 8 -9M31 226l8 -9 8 9','var(--ink-2)',2.7)
    svg+=stroke('M125 422V413H779V421M344 421V413M556 421V413M450 413V351','var(--line-2)',2,extra='stroke-dasharray="6 5"')
    for i,(x,y) in enumerate([(150,118),(450,118),(749,118),(749,283),(450,283),(150,283),(124,478),(341,478),(557,478),(775,478)]):
        k=nodes[i]['id'];n=nodes[i]['name'];c=['blue','blue','orange','orange','green','green','blue','blue','orange','green'][i]
        yy=71 if i<6 else 64
        content=rect(-99,-72,198,yy+97,'transparent','none',14)+f'<g class="machine">{group(symbol(k),0,0,1 if i<6 else .80)}</g>'
        size=21 if z else 20; lines,w=tag(n,size,290 if i<6 else 207)   # the room between neighbours in each row
        if len(lines)==1: content+=f'<g class="tag">'+rect(-w/2,yy-24,w,36,paper,'var(--line)',18,1.6)+text(0,yy+1,n,size,ink)+'</g>'
        else: content+=f'<g class="tag">'+rect(-w/2,yy-34,w,56,paper,'var(--line)',18,1.6)+text(0,yy-9,lines[0],size,ink)+text(0,yy+13,lines[1],size,ink)+'</g>'   # same centre as one line
        svg+=f'<g class="node {c}" data-node="{k}" role="button" tabindex="0" aria-label="{html.escape(n)}" aria-pressed="false" transform="translate({x} {y})">{content}</g>'
    return svg+'</svg>'
def teaser():
    return '<svg viewBox="0 0 440 144" aria-hidden="true">'+stroke('M67 93H375','var(--line-2)',4)+stroke('M67 93H375','var(--blue)',3,extra='class="pathflow"')+''.join(group(symbol(k),x,76,.82,c) for k,x,c in [('data',77,'blue'),('train',221,'orange'),('serve',365,'green')])+'</svg>'
