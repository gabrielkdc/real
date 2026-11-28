export const WIDTH = 10;
export const HEIGHT = 18;
export const colors = ['#A9DCCF', '#F0AFA6', '#BDB4E6', '#EBCB87', '#A9CDE3', '#D5B4CF', '#BED39D'];
const shapes = [
  [[1, 1, 1, 1]], [[1, 1], [1, 1]], [[0, 1, 0], [1, 1, 1]],
  [[0, 1, 1], [1, 1, 0]], [[1, 1, 0], [0, 1, 1]],
  [[1, 0, 0], [1, 1, 1]], [[0, 0, 1], [1, 1, 1]],
];
export type Piece = {cells: number[][]; x: number; y: number; color: number};
export type Game = {board: number[][]; piece: Piece; next: Piece; score: number; lines: number; over: boolean};
export function piece(): Piece {
  const color = Math.floor(Math.random() * shapes.length);
  const cells = shapes[color].map(row => [...row]);
  return {cells, x: Math.floor((WIDTH - cells[0].length) / 2), y: 0, color: color + 1};
}
export function createGame(): Game {
  return {board: Array.from({length: HEIGHT}, () => Array(WIDTH).fill(0)), piece: piece(), next: piece(), score: 0, lines: 0, over: false};
}
export function fits(board: number[][], candidate: Piece) {
  return candidate.cells.every((row, dy) => row.every((cell, dx) => !cell || (
    candidate.x + dx >= 0 && candidate.x + dx < WIDTH && candidate.y + dy >= 0 &&
    candidate.y + dy < HEIGHT && !board[candidate.y + dy][candidate.x + dx]
  )));
}
export function move(game: Game, dx: number, rotate = false): Game {
  if (game.over) { return game; }
  const cells = rotate ? game.piece.cells[0].map((_, x) => game.piece.cells.map(row => row[x]).reverse()) : game.piece.cells;
  const candidate = {...game.piece, cells, x: game.piece.x + dx};
  return fits(game.board, candidate) ? {...game, piece: candidate} : game;
}
export function step(game: Game): Game {
  if (game.over) { return game; }
  const candidate = {...game.piece, y: game.piece.y + 1};
  if (fits(game.board, candidate)) { return {...game, piece: candidate}; }
  const board = game.board.map(row => [...row]);
  game.piece.cells.forEach((row, dy) => row.forEach((cell, dx) => {
    if (cell) { board[game.piece.y + dy][game.piece.x + dx] = game.piece.color; }
  }));
  const remaining = board.filter(row => row.some(cell => !cell));
  const cleared = HEIGHT - remaining.length;
  const nextBoard = [...Array.from({length: cleared}, () => Array(WIDTH).fill(0)), ...remaining];
  return {...game, board: nextBoard, piece: game.next, next: piece(), lines: game.lines + cleared,
    score: game.score + [0, 100, 300, 500, 800][cleared], over: !fits(nextBoard, game.next)};
}
