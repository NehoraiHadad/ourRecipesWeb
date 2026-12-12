import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalNarrator } from '@/lib/voice/localNarrator';
import { useRecipeVoice } from '@/hooks/useRecipeVoice';

class FakeRecognition {
  static instance: FakeRecognition;
  lang = '';
  continuous = false;
  interimResults = false;
  onresult: ((event: any) => void) | null = null;
  onerror: ((event: any) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  abort = vi.fn(() => this.onend?.());
  constructor() { FakeRecognition.instance = this; }
  say(text: string) { this.onresult?.({ results: [[{ transcript: text }]] }); this.onend?.(); }
}
class FakeUtterance {
  text: string;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) { this.text = text; }
}
const speak = vi.fn();
const cancel = vi.fn();
const steps = ['שמים קמח בקערה', 'מוסיפים מים ומערבבים', 'אופים 20 דקות'];

beforeEach(() => {
  vi.useFakeTimers();
  speak.mockClear(); cancel.mockClear();
  vi.stubGlobal('SpeechRecognition', FakeRecognition);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  vi.stubGlobal('speechSynthesis', { speak, cancel, getVoices: () => [{ lang: 'he-IL', localService: true }] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('recipe voice navigation', () => {
  it('advances a step on a natural Hebrew command and does not listen to its own narration', () => {
    const { result } = renderHook(() => useRecipeVoice(steps));
    const recognition = FakeRecognition.instance;
    expect(recognition.start).not.toHaveBeenCalled(); // Opt-in microphone.
    act(() => result.current.toggleMicrophone());
    expect(recognition.start).toHaveBeenCalledTimes(1);
    act(() => recognition.say('שמתי קמח. מה עכשיו?'));
    expect(result.current.stepIndex).toBe(1);
    expect(speak.mock.lastCall?.[0].text).toContain(steps[1]);
    act(() => recognition.say('מה עכשיו')); // Echo during TTS must be ignored.
    expect(result.current.stepIndex).toBe(1);
    const utterance = speak.mock.lastCall![0] as FakeUtterance;
    act(() => utterance.onend?.());
    expect(recognition.start).toHaveBeenCalledTimes(2);
    act(() => recognition.say('חזור על השלב'));
    expect(result.current.stepIndex).toBe(1);
    expect(speak.mock.lastCall?.[0].text).toContain(steps[1]);
  });

  it('displays a browser interim hypothesis without sending it to the recipe', () => {
    const report = vi.fn(() => true);
    const { result } = renderHook(() => useRecipeVoice(steps, report));
    act(() => result.current.toggleMicrophone());
    const recognition = FakeRecognition.instance;
    act(() => recognition.onresult?.({ results: [Object.assign([{transcript:'הוספתי'}], {isFinal:false})] }));
    expect(result.current.interim).toBe('הוספתי');
    expect(report).not.toHaveBeenCalled();
    act(() => recognition.say('עוד לא הוספתי קמח'));
    expect(result.current.interim).toBe('');
    expect(report).toHaveBeenCalledOnce();
  });

  it('routes a mixed cooking report to the active engine before advancing steps', () => {
    const report = vi.fn(() => true);
    const { result } = renderHook(() => useRecipeVoice(steps, report));
    act(() => result.current.toggleMicrophone());
    act(() => FakeRecognition.instance.say('שמתי קמח, מה עכשיו?'));
    expect(report).toHaveBeenCalledWith('שמתי קמח, מה עכשיו?', 0, expect.any(Function));
    expect(result.current.stepIndex).toBe(0);
  });

  it('handles previous, unknown, last-step and stop commands without inventing steps', () => {
    const { result } = renderHook(() => useRecipeVoice(steps));
    const recognition = FakeRecognition.instance;
    act(() => result.current.toggleMicrophone());
    act(() => recognition.say('כמה קמח צריך'));
    expect(result.current.stepIndex).toBe(0);
    expect(result.current.status).toContain('לא זוהתה');
    act(() => result.current.next());
    act(() => (speak.mock.lastCall![0] as FakeUtterance).onend?.());
    act(() => recognition.say('השלב הקודם'));
    expect(result.current.stepIndex).toBe(0);
    act(() => result.current.next());
    act(() => result.current.next());
    act(() => result.current.next());
    expect(result.current.stepIndex).toBe(2);
    expect(result.current.status).toContain('האחרון');
    act(() => (speak.mock.lastCall![0] as FakeUtterance).onend?.());
    act(() => recognition.say('עצור'));
    expect(result.current.microphoneOn).toBe(false);
    expect(result.current.speaking).toBe(false);
    const starts = recognition.start.mock.calls.length;
    act(() => vi.advanceTimersByTime(1000));
    expect(recognition.start).toHaveBeenCalledTimes(starts);
  });

  it('stops on permission denial and releases the microphone on unmount', () => {
    const { result, unmount } = renderHook(() => useRecipeVoice(steps));
    const recognition = FakeRecognition.instance;
    act(() => result.current.toggleMicrophone());
    act(() => recognition.onerror?.({ error: 'not-allowed' }));
    expect(result.current.microphoneOn).toBe(false);
    expect(result.current.status).toContain('הרשאה');
    unmount();
    expect(recognition.abort).toHaveBeenCalled();
    expect(recognition.onend).toBeNull();
  });

  it('interrupts local capture for narration and ignores a late local transcript during playback', () => {
    const interrupt = { current: vi.fn() }, report = vi.fn(() => true);
    const {result} = renderHook(() => useRecipeVoice(steps, report, interrupt));
    act(() => result.current.read());
    expect(interrupt.current).toHaveBeenCalled();
    act(() => result.current.acceptTranscript('הקראה מהטלפון'));
    expect(report).not.toHaveBeenCalled();
    act(() => (speak.mock.lastCall![0] as FakeUtterance).onend?.());
    act(() => result.current.acceptTranscript('עוד לא ערבבתי'));
    expect(report).toHaveBeenCalledWith('עוד לא ערבבתי', 0, expect.any(Function));
  });

  it('keeps a cloud-only Hebrew TTS voice from receiving the transcript or reply', () => {
    vi.stubGlobal('speechSynthesis', { speak, cancel, getVoices: () => [{lang:'he-IL',localService:false}] });
    const {result} = renderHook(() => useRecipeVoice(steps));
    expect(result.current.canSpeak).toBe(false);
    act(() => result.current.speak('תשובה מקומית'));
    expect(speak).not.toHaveBeenCalled();
  });

  it('pauses recognition until Noa has finished playing the entire utterance', async () => {
    let ended!: () => void;
    const playback = vi.spyOn(LocalNarrator.prototype, 'play').mockImplementation(() =>
      new Promise<void>(resolve => { ended=resolve; }));
    const prime = vi.spyOn(LocalNarrator.prototype, 'unlock').mockResolvedValue({} as AudioContext);
    try {
      const {result} = renderHook(() => useRecipeVoice(steps));
      act(() => {result.current.setInstalled(true); result.current.chooseVoice(true);});
      act(() => result.current.toggleMicrophone());
      const recognition = FakeRecognition.instance;
      act(() => result.current.read());
      expect(playback).toHaveBeenCalledOnce();
      expect(result.current.speaking).toBe(true);
      act(() => recognition.say('השלב הבא'));
      expect(result.current.stepIndex).toBe(0);
      expect(recognition.start).toHaveBeenCalledTimes(1);
      await act(async () => ended());
      expect(result.current.speaking).toBe(false);
      expect(recognition.start).toHaveBeenCalledTimes(2);
    } finally { playback.mockRestore(); prime.mockRestore(); }
  });

  it('discards a pending spoken brain reply when the user stops', () => {
    let reply!: (text:string) => void;
    const {result} = renderHook(() => useRecipeVoice(steps, (_text,_step,say) => {reply=say; return true;}));
    act(() => result.current.acceptTranscript('הוספתי מים'));
    act(() => result.current.stop());
    act(() => reply('עדכון מוצע'));
    expect(speak).not.toHaveBeenCalled();
  });

  it('allows button navigation when browser speech APIs are absent', () => {
    vi.stubGlobal('SpeechRecognition', undefined);
    vi.stubGlobal('SpeechSynthesisUtterance', undefined);
    const { result } = renderHook(() => useRecipeVoice(steps));
    expect(result.current.canSpeak).toBe(false);
    expect(result.current.canListen).toBe(false);
    act(() => result.current.next());
    expect(result.current.stepIndex).toBe(1);
  });
});

it('shares the restored step with the cooking card and interrupts stale narration on tap', () => {
  const onStep = vi.fn();
  const {result, rerender} = renderHook((step: number) =>
    useRecipeVoice(steps, undefined, undefined, undefined, {step, onStep}), {initialProps: 1});
  act(() => result.current.next());
  expect(onStep).toHaveBeenCalledWith(2);
  expect(speak.mock.lastCall?.[0].text).toContain(steps[2]);
  rerender(2);
  expect(result.current.speaking).toBe(true);
  rerender(0);
  expect(result.current.speaking).toBe(false);
  act(() => result.current.read());
  expect(speak.mock.lastCall?.[0].text).toContain(steps[0]);
});
