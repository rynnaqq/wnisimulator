import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowSquareOut, CheckCircle, LockKey, LockKeyOpen, Timer, WarningCircle, XCircle } from '@phosphor-icons/react';
import type { GameAction, GameView, JailQuizResult, JailQuizView } from '../../../packages/game/src/types';
import { Button, Dialog, money } from './ui';
import './jail-quiz.css';

interface Props {
  game: GameView | null;
  roomCode?: string;
  myPlayerId?: string;
  busy: boolean;
  connected: boolean;
  active: boolean;
  onAction: (action: GameAction) => Promise<unknown>;
  onOpenChange?: (open: boolean) => void;
}

const read = (key: string) => { try { return sessionStorage.getItem(key); } catch { return null; } };
const write = (key: string) => { try { sessionStorage.setItem(key, 'seen'); } catch { /* The result remains dismissible without storage. */ } };

function Attempts({ used, current, maximum }: { used: number; current?: number; maximum: number }) {
  return <div className="jail-quiz-attempts" aria-label={`${used} dari ${maximum} kesempatan sudah dipakai`}>
    {Array.from({ length: maximum }, (_, index) => {
      const attempt = index + 1;
      const state = attempt < (current ?? used + 1) ? 'used' : attempt === current ? 'current' : 'left';
      return <span key={attempt} className={`jail-quiz-attempt jail-quiz-attempt-${state}`} aria-hidden="true">{attempt}</span>;
    })}
  </div>;
}

function ResultDetails({ result }: { result: JailQuizResult }) {
  return <>
    <div className={`jail-quiz-result-mark jail-quiz-result-${result.outcome}`}>
      {result.outcome === 'correct' ? <CheckCircle size={30} weight="fill" /> : result.outcome === 'timeout' ? <Timer size={30} weight="fill" /> : <XCircle size={30} weight="fill" />}
      <div><strong>{result.outcome === 'correct' ? 'Jawaban benar' : result.outcome === 'timeout' ? 'Waktu habis' : 'Belum tepat'}</strong><span>{result.outcome === 'correct' ? 'Pintu Lapas terbuka.' : `Jawaban yang benar: ${result.correctAnswer}`}</span></div>
    </div>
    <a className="jail-quiz-source" href={result.source.url} target="_blank" rel="noopener noreferrer">
      <span><small>SUMBER SOAL</small><strong>{result.source.title}</strong></span><ArrowSquareOut size={18} aria-hidden="true" />
    </a>
  </>;
}

export default function JailQuiz({ game, roomCode, myPlayerId, busy, connected, active, onAction, onOpenChange }: Props) {
  const [remainingMs, setRemainingMs] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [dismissedReady, setDismissedReady] = useState('');
  const [acknowledgedResult, setAcknowledgedResult] = useState('');
  const timer = useRef<{ id: string; deadline: number } | null>(null);
  const timedOut = useRef(new Set<string>());
  const submission = useRef(false);
  const actionRef = useRef(onAction);
  actionRef.current = onAction;

  const scope = game && roomCode && myPlayerId ? `${roomCode}:${game.matchId ?? game.players.map(player => player.id).join(',')}:${myPlayerId}` : '';
  const projectedQuiz = game?.jailQuiz;
  const projectedResult = game?.jailQuizResult;
  const quiz = projectedQuiz?.playerId === myPlayerId ? projectedQuiz : undefined;
  const result = projectedResult?.playerId === myPlayerId ? projectedResult : undefined;
  const decision = game?.decision;
  const ownsDecision = decision?.playerId === myPlayerId;
  const ready = Boolean(ownsDecision && decision?.kind === 'jail' && decision.options.some(option => option.action.type === 'jail_quiz_start'));
  const finalResult = result?.outcome === 'correct' || result?.exhausted ? result : undefined;
  const resultKey = finalResult && scope ? `wni-jail-quiz-result-v1:${scope}:${finalResult.id}` : '';
  const resultSeen = Boolean(resultKey && (acknowledgedResult === resultKey || read(resultKey)));
  const readySignature = ready ? `${scope}:${result?.id ?? 'first'}:${result?.attemptsUsed ?? 0}` : '';
  const showFinalResult = Boolean(active && finalResult && !resultSeen);
  const showActiveQuiz = Boolean(active && quiz && ownsDecision && decision?.kind === 'quiz');
  const showReady = Boolean(active && ready && dismissedReady !== readySignature && !showFinalResult);
  const open = showActiveQuiz || showReady || showFinalResult;

  useLayoutEffect(() => { onOpenChange?.(open); return () => onOpenChange?.(false); }, [open, onOpenChange]);
  useEffect(() => { setDismissedReady(''); setAcknowledgedResult(''); setSubmitting(false); submission.current = false; timedOut.current.clear(); timer.current = null; }, [scope]);
  useEffect(() => { if (quiz) setSubmitting(false); }, [quiz?.id]);

  useEffect(() => {
    if (!quiz || !showActiveQuiz) { timer.current = null; return; }
    const authoritativeDeadline = performance.now() + Math.max(0, quiz.expiresAt - quiz.serverNow);
    if (!timer.current || timer.current.id !== quiz.id) timer.current = { id: quiz.id, deadline: authoritativeDeadline };
    else timer.current.deadline = Math.min(timer.current.deadline, authoritativeDeadline);
    const update = () => {
      const left = Math.max(0, (timer.current?.deadline ?? performance.now()) - performance.now());
      setRemainingMs(left);
      if (left === 0 && !timedOut.current.has(quiz.id) && !submission.current) {
        timedOut.current.add(quiz.id);
        submission.current = true;
        setSubmitting(true);
        void actionRef.current({ type: 'jail_quiz_timeout', optionId: quiz.id }).catch(() => {}).finally(() => { submission.current = false; setSubmitting(false); });
      }
    };
    update();
    const interval = window.setInterval(update, 50);
    return () => window.clearInterval(interval);
  }, [quiz?.id, quiz?.expiresAt, quiz?.serverNow, showActiveQuiz]);

  const act = async (action: GameAction) => {
    if (busy || submitting || submission.current || !connected) return;
    submission.current = true;
    setSubmitting(true);
    try { await onAction(action); } catch { /* The connection surface reports the failure and leaves the choice available. */ }
    finally { submission.current = false; setSubmitting(false); }
  };
  const dismissResult = () => { if (resultKey) { write(resultKey); setAcknowledgedResult(resultKey); } };
  const closeReady = () => setDismissedReady(readySignature);

  if (!open || !game || !myPlayerId) return null;
  if (showActiveQuiz && quiz) return <ActiveQuiz quiz={quiz} disabled={busy || submitting || !connected || remainingMs <= 0} remainingMs={remainingMs} onAnswer={optionId => void act({ type: 'jail_quiz_answer', optionId })} />;
  if (showFinalResult && finalResult) return <Dialog title={finalResult.outcome === 'correct' ? 'Kamu bebas dari Lapas.' : 'Kesempatanmu habis.'} onClose={dismissResult} className="jail-quiz-dialog jail-quiz-result-dialog">
    <div data-testid="jail-quiz-result" className="jail-quiz-result-body">
      <ResultDetails result={finalResult} />
      {finalResult.exhausted && <div className="jail-quiz-penalty"><WarningCircle size={22} weight="fill" /><p><strong>Jaminan wajib {money(finalResult.penalty)}</strong><span>Kamu dibebaskan, lalu giliran berakhir.</span></p></div>}
      <Attempts used={finalResult.attemptsUsed} maximum={3} />
      <Button className="full-width" onClick={dismissResult}>Kembali ke papan <ArrowRight size={18} /></Button>
    </div>
  </Dialog>;

  const previous = result && !result.exhausted && result.outcome !== 'correct' ? result : undefined;
  const start = decision?.options.find(option => option.action.type === 'jail_quiz_start');
  return <Dialog title={previous ? 'Coba satu soal lagi.' : 'Uji sejarah untuk bebas.'} onClose={closeReady} className="jail-quiz-dialog jail-quiz-ready-dialog">
    <div data-testid="jail-quiz-ready" className="jail-quiz-ready">
      {previous ? <ResultDetails result={previous} /> : <div className="jail-quiz-lock"><LockKey size={42} weight="duotone" /><p><strong>10 detik per soal</strong><span>Jawab benar untuk langsung bebas. Kamu punya tiga kesempatan.</span></p></div>}
      <Attempts used={previous?.attemptsUsed ?? 0} maximum={3} />
      <div className="jail-quiz-penalty"><WarningCircle size={22} weight="fill" /><p><strong>Gagal tiga kali: tebusan Rp1,5 juta, lalu giliran selesai.</strong></p></div>
      <p className="jail-quiz-ready-note"><Timer size={18} />Waktu baru berjalan setelah kamu membuka soal.</p>
      {start && <Button className="full-width" disabled={busy || submitting || !connected} onClick={() => void act(start.action)}>{start.label}<ArrowRight size={18} /></Button>}
    </div>
  </Dialog>;
}

function ActiveQuiz({ quiz, remainingMs, disabled, onAnswer }: { quiz: JailQuizView; remainingMs: number; disabled: boolean; onAnswer: (optionId: string) => void }) {
  const firstAnswer = useRef<HTMLButtonElement>(null);
  const seconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const progress = Math.max(0, Math.min(100, remainingMs / (quiz.timeLimitSeconds * 10)));
  useEffect(() => { if (!disabled) firstAnswer.current?.focus({ preventScroll: true }); }, [quiz.id, disabled]);
  return <Dialog title={`Kesempatan ${quiz.attempt} dari ${quiz.maxAttempts}`} onClose={() => {}} dismissible={false} className="jail-quiz-dialog jail-quiz-active-dialog">
    <div data-testid="jail-quiz-active" className="jail-quiz-active">
      <div className={`jail-quiz-clock ${seconds <= 3 ? 'jail-quiz-clock-urgent' : ''}`}>
        <div><span><Timer size={20} weight="fill" />WAKTU MENJAWAB</span><strong data-testid="jail-quiz-seconds">{seconds}<small>detik</small></strong></div>
        <div className="jail-quiz-progress" role="progressbar" aria-label="Waktu menjawab tersisa" aria-valuemin={0} aria-valuemax={quiz.timeLimitSeconds} aria-valuenow={Math.ceil(remainingMs / 1000)}><i style={{ width: `${progress}%` }} /></div>
      </div>
      <Attempts used={quiz.attempt - 1} current={quiz.attempt} maximum={quiz.maxAttempts} />
      <p className="jail-quiz-question">{quiz.question}</p>
      <div className="jail-quiz-options" aria-label="Pilihan jawaban">
        {quiz.options.map((option, index) => <button key={option.id} ref={index === 0 ? firstAnswer : undefined} type="button" autoFocus={index === 0} data-option-id={option.id} disabled={disabled} onClick={() => onAnswer(option.id)}><span>{String.fromCharCode(65 + index)}</span>{option.label}</button>)}
      </div>
      <p className="jail-quiz-no-close"><LockKeyOpen size={16} />Pilih satu jawaban sebelum waktu habis. Soal tidak dapat ditutup.</p>
    </div>
  </Dialog>;
}
