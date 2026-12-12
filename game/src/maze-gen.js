// maze-gen.js — seeded procedural labyrinth generation.
// A recursive-backtracker maze on a cell grid, braided with loop shortcuts.
// Some loop openings become "tide gates": walls that breathe open and shut on
// a timer. They only ever sit on shortcuts, so the spanning-tree route through
// the maze is always open and the player can never be sealed in.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const DEPTHS = [
  { name: "Depth I — The Sunken Court", cols: 17, rows: 13, keys: 2, flasks: 3, embers: 14, tideGates: 4, wraithDelay: 26 },
  { name: "Depth II — The Drowned Archive", cols: 23, rows: 17, keys: 3, flasks: 4, embers: 20, tideGates: 7, wraithDelay: 20 },
  { name: "Depth III — The Heart of the Tide", cols: 29, rows: 21, keys: 3, flasks: 5, embers: 26, tideGates: 10, wraithDelay: 15 },
];

// Tile codes in the expanded (2n+1) grid.
export const TILE = { WALL: 0, FLOOR: 1, TIDE: 2 };

export function generateMaze(depth, seed) {
  const rng = makeRng(seed * 2654435761 + depth.cols * 97 + depth.rows);
  const { cols, rows } = depth;
  const W = cols * 2 + 1, H = rows * 2 + 1;
  const grid = new Uint8Array(W * H); // all WALL
  const at = (x, y) => y * W + x;
  const visited = new Uint8Array(cols * rows);
  const stack = [[0, 0]];
  visited[0] = 1;
  grid[at(1, 1)] = TILE.FLOOR;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = DIRS
      .map(([dx, dy]) => [cx + dx, cy + dy, dx, dy])
      .filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited[ny * cols + nx]);
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, dx, dy] = options[Math.floor(rng() * options.length)];
    visited[ny * cols + nx] = 1;
    grid[at(cx * 2 + 1 + dx, cy * 2 + 1 + dy)] = TILE.FLOOR;
    grid[at(nx * 2 + 1, ny * 2 + 1)] = TILE.FLOOR;
    stack.push([nx, ny]);
  }

  // Braid: knock extra holes so there are loops (wrong turns that loop back,
  // shortcuts worth learning). A share of those holes become tide gates.
  const loopHoles = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (grid[at(x, y)] !== TILE.WALL) continue;
    const horiz = grid[at(x - 1, y)] !== TILE.WALL && grid[at(x + 1, y)] !== TILE.WALL && x % 2 === 0 && y % 2 === 1;
    const vert = grid[at(x, y - 1)] !== TILE.WALL && grid[at(x, y + 1)] !== TILE.WALL && x % 2 === 1 && y % 2 === 0;
    if ((horiz || vert) && rng() < 0.16) loopHoles.push([x, y]);
  }
  shuffle(loopHoles, rng);
  const tide = new Set();
  loopHoles.forEach(([x, y], i) => {
    if (i < depth.tideGates) { grid[at(x, y)] = TILE.TIDE; tide.add(at(x, y)); }
    else grid[at(x, y)] = TILE.FLOOR;
  });

  const start = { x: 1, y: 1 };
  const dist = bfsDistances(grid, W, H, start, true);
  // Exit: the farthest reachable floor tile — the way out is worth finding.
  let exit = start, best = -1;
  for (let y = 1; y < H - 1; y += 2) for (let x = 1; x < W - 1; x += 2) {
    const d = dist[at(x, y)];
    if (d > best) { best = d; exit = { x, y }; }
  }

  // Scatter pickups on floor cells away from start, spread by distance bands
  // so keys force real exploration instead of clustering near the entrance.
  const cells = [];
  for (let y = 1; y < H - 1; y += 2) for (let x = 1; x < W - 1; x += 2) {
    const d = dist[at(x, y)];
    if (d > 6 && !(x === exit.x && y === exit.y)) cells.push({ x, y, d });
  }
  cells.sort((a, b) => a.d - b.d);
  const pickSpread = (count, taken) => {
    const out = [];
    for (let i = 0; i < count; i++) {
      const lo = Math.floor((i / count) * cells.length);
      const hi = Math.floor(((i + 1) / count) * cells.length);
      for (let tries = 0; tries < 40; tries++) {
        const c = cells[lo + Math.floor(rng() * Math.max(1, hi - lo))];
        const k = c.y * W + c.x;
        if (c && !taken.has(k)) { taken.add(k); out.push({ x: c.x, y: c.y }); break; }
      }
    }
    return out;
  };
  const taken = new Set([start.y * W + start.x, exit.y * W + exit.x]);
  const keys = pickSpread(depth.keys, taken);
  const flasks = pickSpread(depth.flasks, taken);
  const embers = pickSpread(depth.embers, taken);

  return { grid, W, H, start, exit, keys, flasks, embers, tide, seed, depth, par: best };
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Breadth-first distances over passable tiles. tideOpen=false treats closed
// tide gates as walls (used by the wraith and click-to-walk pathfinding).
export function bfsDistances(grid, W, H, from, tideOpen) {
  const dist = new Int32Array(W * H).fill(-1);
  const queue = [from.y * W + from.x];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head], cx = cur % W, cy = (cur / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx, t = grid[ni];
      if (dist[ni] !== -1 || t === TILE.WALL || (t === TILE.TIDE && !tideOpen)) continue;
      dist[ni] = dist[cur] + 1;
      queue.push(ni);
    }
  }
  return dist;
}

// Shortest path (list of tiles, excluding `from`) or null.
export function findPath(grid, W, H, from, to, tideOpen) {
  const prev = new Int32Array(W * H).fill(-2);
  const queue = [from.y * W + from.x];
  prev[queue[0]] = -1;
  const goal = to.y * W + to.x;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === goal) break;
    const cx = cur % W, cy = (cur / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const ni = ny * W + nx, t = grid[ni];
      if (prev[ni] !== -2 || t === TILE.WALL || (t === TILE.TIDE && !tideOpen)) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
  }
  if (prev[goal] === -2) return null;
  const path = [];
  for (let cur = goal; cur !== -1; cur = prev[cur]) path.push({ x: cur % W, y: (cur / W) | 0 });
  path.reverse();
  return path.slice(1);
}
