import { buildAiReportPayload } from '../../src/db/aiReportsCore';

describe('AI reports', () => {
  it('builds bounded guest report payloads for chat review', () => {
    const payload = buildAiReportPayload(
      { id: 'm1', content: 'bad response' },
      [
        { role: 'user', content: 'hello' },
        { role: 'assistant', content: 'bad response'.repeat(200) },
      ],
      null,
      '2026-05-23T01:00:00.000Z'
    );

    expect(payload).toMatchObject({
      messageId: 'm1',
      reporterUid: null,
      reporterType: 'guest',
      createdAt: '2026-05-23T01:00:00.000Z',
      status: 'new',
      sourceScreen: 'chat',
    });
    expect(payload.conversationExcerpt.length).toBeLessThanOrEqual(1200);
  });

  it('marks authenticated reporters', () => {
    const payload = buildAiReportPayload(
      { id: 'm1', content: 'response' },
      [{ role: 'assistant', content: 'response' }],
      'uid-1'
    );
    expect(payload.reporterType).toBe('authenticated');
    expect(payload.reporterUid).toBe('uid-1');
  });
});
