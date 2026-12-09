import { describe, expect, it } from 'vitest';
import { decodeMediaChunkFrame, encodeMediaChunkFrame } from '../../src/network/webrtcManager';

describe('WebRTC binary media chunk framing', () => {
  it('encodes and decodes binary attachment chunks without corruption', () => {
    const attachmentId = '12345678-1234-4123-8123-1234567890ab';
    const payload = new Uint8Array([10, 20, 30, 40, 255, 0, 42]);
    const frame = encodeMediaChunkFrame(attachmentId, 3, 12, payload);
    const decoded = decodeMediaChunkFrame(frame);

    expect(decoded).not.toBeNull();
    expect(decoded?.attachmentId).toBe(attachmentId);
    expect(decoded?.chunkIndex).toBe(3);
    expect(decoded?.totalChunks).toBe(12);
    expect(Array.from(decoded?.data ?? [])).toEqual(Array.from(payload));
  });
});
