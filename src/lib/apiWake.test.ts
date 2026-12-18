import { describe, expect, it, vi } from 'vitest';
import { createApiWake } from './apiWake';

describe('wake before Internal API traffic', () => {
  it('coalesces simultaneous probes, then rechecks after idle', async () => {
    let time = 0;
    const probe = vi.fn(async () => Response.json({ success: true }));
    const wake = createApiWake(probe, () => time);
    expect(await Promise.all([wake.ready(), wake.ready()])).toEqual([true, true]);
    expect(wake.lastFailure()).toBeNull();
    time = 230_000;
    wake.record(200);
    time += 120_000;
    await wake.ready();
    expect(probe).toHaveBeenCalledTimes(1);
    time += 120_000;
    await wake.ready();
    expect(probe).toHaveBeenCalledTimes(2);
    wake.record(502);
    await wake.ready();
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it('retries fast cold-start 502 responses beyond 4 attempts and succeeds when API finishes booting', async () => {
    let time = 0;
    const delay = vi.fn(async (ms: number) => {
      time += ms;
    });
    let calls = 0;
    const probe = vi.fn(async () => {
      calls += 1;
      if (calls <= 5) return new Response(null, { status: 502 });
      return Response.json({ success: true });
    });
    const wake = createApiWake(probe, () => time, delay);
    expect(await wake.ready()).toBe(true);
    expect(probe).toHaveBeenCalledTimes(6);
    expect(delay).toHaveBeenCalledTimes(5);
    expect(wake.lastFailure()).toBeNull();
  });

  it('bounds retries and stops immediately for maintenance', async () => {
    let time = 0;
    const delay = vi.fn(async (ms: number) => {
      time += ms;
    });
    const probe = vi.fn(async () => new Response(null, { status: 502 }));
    const wake = createApiWake(probe, () => time, delay);
    expect(await wake.ready()).toBe(false);
    expect(probe).toHaveBeenCalledTimes(8);
    expect(delay).toHaveBeenCalledTimes(7);
    expect(wake.lastFailure()).toBe('unavailable');

    probe.mockResolvedValue(new Response(null, { status: 503, headers: { 'X-Maintenance-Mode': '1' } }));
    expect(await wake.ready()).toBe(false);
    expect(probe).toHaveBeenCalledTimes(9);
    expect(wake.lastFailure()).toBe('maintenance');
  });

  it('stops retrying once the 25s wake budget is exceeded by slow timeouts', async () => {
    let time = 0;
    const delay = vi.fn(async (ms: number) => {
      time += ms;
    });
    const probe = vi.fn(async () => {
      time += 4_000;
      throw new DOMException('Aborted', 'AbortError');
    });
    const wake = createApiWake(probe, () => time, delay);
    expect(await wake.ready()).toBe(false);
    // 4 attempts with 4s timeout + delays (0.5 + 1.0 + 1.5 + 2.5 = 5.5s) exceed 25s before 8 attempts
    expect(probe.mock.calls.length).toBeLessThan(8);
    expect(wake.lastFailure()).toBe('unavailable');
  });
});
