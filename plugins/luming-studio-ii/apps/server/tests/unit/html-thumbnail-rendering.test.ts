import { expect, test, vi } from 'vitest';
import { createHtmlThumbnailRenderer } from '../../src/modules/html-pages/application/index.js';

function fixture() {
  const jobs = new Map<
    string,
    {
      readonly cancelIfUnused: (allowReturn?: boolean) => boolean;
      readonly finish: (bytes: Uint8Array | undefined) => void;
      readonly fail: (error: Error) => void;
    }
  >();
  const request = createHtmlThumbnailRenderer(
    (source, cancelIfUnused) =>
      new Promise<Uint8Array | undefined>((resolve, reject) => {
        jobs.set(source, { cancelIfUnused, finish: resolve, fail: reject });
      }),
  );

  return { jobs, request };
}

test('queued thumbnails whose cards have been left do not consume a render slot', async () => {
  const { request, jobs } = fixture();
  const connected = () => false;
  let left = false;
  const obsolete = () => left;
  const bytes = new Uint8Array([1]);
  const activeA = request('a', 0n, 'a', connected);
  const activeB = request('b', 0n, 'b', connected);
  const old = request('old', 0n, 'old', obsolete);
  const selected = request('selected', 0n, 'selected', connected);

  await vi.waitFor(() => expect([...jobs.keys()]).toEqual(['a', 'b']));
  left = true;
  jobs.get('a')?.finish(bytes);
  jobs.get('b')?.finish(bytes);
  await expect(old).resolves.toBeUndefined();
  await vi.waitFor(() => expect([...jobs.keys()]).toEqual(['a', 'b', 'selected']));
  jobs.get('selected')?.finish(bytes);
  await expect(Promise.all([activeA, activeB, selected])).resolves.toEqual([bytes, bytes, bytes]);
});

test('a same-version card remount reuses the running capture during disconnect checks', async () => {
  const { request, jobs } = fixture();
  let left = false;
  const initial = request('page', 0n, 'first', () => left);
  await vi.waitFor(() => expect(jobs.has('first')).toBe(true));
  const job = jobs.get('first')!;
  left = true;
  expect(job.cancelIfUnused(true)).toBe(false);
  const reopened = request('page', 0n, 'should-not-render', () => false);
  expect(reopened).toBe(initial);
  expect(job.cancelIfUnused(true)).toBe(false);
  const bytes = new Uint8Array([7]);
  job.finish(bytes);
  await expect(reopened).resolves.toEqual(bytes);
  await expect(request('page', 0n, 'should-not-render', () => false)).resolves.toEqual(bytes);
  expect([...jobs.keys()]).toEqual(['first']);
});

test('an abandoned running capture releases its identity and a replacement preserves render errors', async () => {
  const { request, jobs } = fixture();
  let left = false;
  const initial = request('page', 1n, 'first', () => left);
  await vi.waitFor(() => expect(jobs.has('first')).toBe(true));
  const job = jobs.get('first')!;
  left = true;
  expect(job.cancelIfUnused(true)).toBe(false);
  expect(job.cancelIfUnused(true)).toBe(true);
  const reopened = request('page', 1n, 'replacement', () => false);
  expect(reopened).not.toBe(initial);
  job.finish(undefined);
  await expect(initial).resolves.toBeUndefined();
  await vi.waitFor(() => expect(jobs.has('replacement')).toBe(true));
  expect(request('page', 1n, 'should-not-render', () => false)).toBe(reopened);
  const error = new Error('HTML 缩略图渲染失败或超时。');
  const failure = expect(reopened).rejects.toBe(error);
  jobs.get('replacement')?.fail(error);
  await failure;
});
