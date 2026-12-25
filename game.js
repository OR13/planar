const board = document.querySelector('svg');
const lines = document.querySelector('#lines');
const dots = document.querySelector('#dots');
const statusText = document.querySelector('#status');
const next = document.querySelector('#next');
let size = 5;
let points, edges, active;

function start() {
  active = null;
  // A cycle with a fan of diagonals is planar in vertex order.
  const order = Array.from({length: size}, (_, i) => i);
  [order[1], order[3]] = [order[3], order[1]];
  points = order.map(i => {
    const a = 2 * Math.PI * i / size - Math.PI / 2;
    return [Math.round(250 + 195 * Math.cos(a)), Math.round(190 + 145 * Math.sin(a))];
  });
  edges = points.map((_, i) => [i, (i + 1) % size]);
  for (let i = 2; i < size - 1; i++) edges.push([0, i]);
  lines.innerHTML = '<line/>'.repeat(edges.length);
  dots.innerHTML = points.map((_, i) =>
    `<circle r="15" tabindex="0" aria-label="Dot ${i + 1}"/>`).join('');
  draw();
}

function side([x,y], [u,v], [a,b]) {
  return (u-x)*(b-y) - (v-y)*(a-x);
}

function intersects([i,j], [k,l]) {
  const [a,b,c,d] = [points[i], points[j], points[k], points[l]];
  if (new Set([i,j,k,l]).size < 4) {
    // Adjacent segments may share one endpoint but cannot overlap.
    const [p,q] = i === k || i === l ? [a,b] : [b,a];
    const r = p === c ? d : c;
    return side(p,q,r) === 0 && (q[0]-p[0])*(r[0]-p[0]) + (q[1]-p[1])*(r[1]-p[1]) > 0;
  }
  for (const axis of [0,1]) {
    if (Math.max(a[axis],b[axis]) < Math.min(c[axis],d[axis]) ||
        Math.max(c[axis],d[axis]) < Math.min(a[axis],b[axis])) return false;
  }
  return side(a,b,c)*side(a,b,d) <= 0 && side(c,d,a)*side(c,d,b) <= 0;
}

function draw() {
  const crossed = new Set();
  let count = 0;
  edges.forEach((edge, i) => {
    for (let j = 0; j < i; j++) {
      if (intersects(edge, edges[j])) {
        crossed.add(i).add(j);
        count++;
      }
    }
  });
  edges.forEach(([a,b], i) => {
    const line = lines.children[i];
    line.classList.toggle('crossed', crossed.has(i));
    ['x1','y1','x2','y2'].forEach((key,j) => line.setAttribute(key, [...points[a], ...points[b]][j]));
  });
  points.forEach(([x,y], i) => {
    dots.children[i].setAttribute('cx', x);
    dots.children[i].setAttribute('cy', y);
  });
  next.hidden = count > 0;
  statusText.textContent = count ? count + (count === 1 ? ' crossing' : ' crossings') : 'Solved!';
}

function move(i,x,y) {
  x = Math.max(20, Math.min(480, Math.round(x)));
  y = Math.max(20, Math.min(360, Math.round(y)));
  if (points.some(([a,b],j) => i !== j && Math.hypot(a-x,b-y) < 34)) return;
  points[i] = [x,y];
  draw();
}

const indexOfDot = el => [...dots.children].indexOf(el);
dots.onpointerdown = e => {
  if (!e.isPrimary || e.button !== 0) return;
  active = indexOfDot(e.target);
  e.target.setPointerCapture(e.pointerId);
};
dots.onpointermove = e => {
  if (!e.isPrimary || active == null) return;
  const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(board.getScreenCTM().inverse());
  move(active,p.x,p.y);
};
dots.onlostpointercapture = () => { active = null; };
dots.onkeydown = e => {
  const delta = {ArrowLeft:[-10,0], ArrowRight:[10,0], ArrowUp:[0,-10], ArrowDown:[0,10]}[e.key];
  if (!delta) return;
  e.preventDefault();
  const i = indexOfDot(e.target);
  move(i, points[i][0]+delta[0], points[i][1]+delta[1]);
};
document.querySelector('#reset').onclick = start;
next.onclick = () => {
  size = size === 9 ? 5 : size + 1;
  start();
  dots.firstChild.focus();
};
start();
