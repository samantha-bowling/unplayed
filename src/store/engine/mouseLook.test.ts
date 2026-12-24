import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMouseLook, setMouseSpeed, type MouseLook } from './mouseLook';

const move = (movementX: number, movementY: number, clientX = 500, clientY = 300) => ({ movementX, movementY, clientX, clientY });

describe('mouse look', () => {
  let canvas: HTMLCanvasElement;
  let locked: Element | null;
  let look: MouseLook;
  const onChange = vi.fn();
  const onEsc = vi.fn();
  const lockTo = (el: Element | null) => {
    locked = el;
    document.dispatchEvent(new Event('pointerlockchange'));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    setMouseSpeed(100);
    locked = null;
    canvas = document.createElement('canvas');
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 600 }) as DOMRect;
    canvas.requestPointerLock = vi.fn(async () => lockTo(canvas)) as never;
    Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => locked });
    document.exitPointerLock = vi.fn(() => lockTo(null));
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    look = createMouseLook({ canvas, onChange, onEsc });
  });
  afterEach(() => look.dispose());

  it('turns the view only while it has the mouse, the same amount both ways', () => {
    expect(look.moved(move(10, 10))).toBeNull();
    look.take();
    expect(look.hold).toBe('held');
    expect(look.moved(move(400, 0))).toEqual([0, 0]); // the jump as it's taken
    const [x, y] = look.moved(move(10, 10))!;
    expect(x * 0.004).toBeCloseTo(y * 0.003);
    expect(look.moved(move(5000, 0))![0]).toBeLessThan(100); // a wild report
  });

  it("tells Esc from a panel opening, and from another window coming up", () => {
    look.take();
    look.drop();
    expect(look.hold).toBe('free');
    expect(onEsc).not.toHaveBeenCalled();
    look.take();
    vi.mocked(document.hasFocus).mockReturnValue(false);
    lockTo(null);
    expect(onEsc).not.toHaveBeenCalled();
    vi.mocked(document.hasFocus).mockReturnValue(true);
    look.take();
    lockTo(null);
    expect(look.hold).toBe('free');
    expect(onEsc).toHaveBeenCalledTimes(1);
  });

  it('lets go again if something opened while the browser was answering', () => {
    canvas.requestPointerLock = vi.fn() as never;
    look.take();
    look.drop();
    lockTo(canvas);
    expect(locked).toBeNull();
    expect(look.hold).toBe('free');
  });

  it("where the mouse can't be held, hides the cursor and keeps turning at the edges", async () => {
    canvas.requestPointerLock = vi.fn(() => Promise.reject(new Error('sandboxed'))) as never;
    look.take();
    await Promise.resolve();
    await Promise.resolve();
    expect(look.hold).toBe('loose');
    look.moved(move(3, 0));
    expect(look.edge(0.1)).toBeNull();
    look.moved(move(3, 0, 995));
    expect(look.edge(0.1)![0]).toBeGreaterThan(0);
    look.left();
    expect(look.edge(0.1)).toBeNull();
    window.dispatchEvent(new Event('blur'));
    expect(look.hold).toBe('free');
  });

  it("a refusal once it's worked is only for now: the cursor stays", async () => {
    look.take();
    look.drop();
    canvas.requestPointerLock = vi.fn(() => Promise.reject(new Error('too soon'))) as never;
    look.take();
    await Promise.resolve();
    await Promise.resolve();
    expect(look.hold).toBe('free');
  });
});
