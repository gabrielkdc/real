import {createGame, fits, HEIGHT, move, step, WIDTH} from '../src/tetris';

test('movement and rotation cannot cross the wall', () => {
  const game = createGame();
  game.piece = {cells: [[1], [1], [1], [1]], x: WIDTH - 1, y: 0, color: 1};
  expect(move(game, 1)).toBe(game);
  expect(move(game, 0, true)).toBe(game);
  expect(fits(game.board, game.piece)).toBe(true);
});
test('locking a piece clears a complete line and awards points', () => {
  const game = createGame();
  game.board[HEIGHT - 1] = Array(WIDTH).fill(2);
  game.board[HEIGHT - 1][0] = 0;
  game.piece = {cells: [[1]], x: 0, y: HEIGHT - 1, color: 1};
  const result = step(game);
  expect(result.lines).toBe(1);
  expect(result.score).toBe(100);
  expect(result.board).toHaveLength(HEIGHT);
  expect(result.board.every(row => row.every(cell => cell === 0))).toBe(true);
  expect(game.board[HEIGHT - 1][0]).toBe(0);
});
test('a blocked spawn ends the game', () => {
  const game = createGame();
  game.board[0] = Array(WIDTH).fill(2);
  game.board[0][0] = 0;
  game.piece = {cells: [[1]], x: 0, y: HEIGHT - 1, color: 1};
  game.next = {cells: [[1, 1]], x: 4, y: 0, color: 3};
  const result = step(game);
  expect(result.over).toBe(true);
  expect(step(result)).toBe(result);
});
