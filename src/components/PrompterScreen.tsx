import React, { useEffect, useRef, useState, useCallback } from 'react';
import { PrompterSettings, WordToken, ScriptLine, ChapterMarker } from '../types';
import { ChevronUp, ChevronDown, Bookmark, List, X, RotateCcw, FastForward, MousePointerClick } from 'lucide-react';
import { globalAudioState } from '../utils/speechRecognition';

interface PrompterScreenProps {
  lines: ScriptLine[];
  tokens: WordToken[];
  chapters?: ChapterMarker[];
  currentSpokenTokenIndex: number;
  speechMatchCount: number;
  manualJumpRevision: number;
  resetRevision: number;
  isSettingsOpen?: boolean;
  hasSpokenStarted: boolean;
  isPlaying: boolean;
  audioVolume?: number;
  settings: PrompterSettings;
  onUpdateProgress: (percent: number) => void;
  onSelectTokenIndex: (index: number, startPlaying?: boolean) => void;
  onSyncGuideTokenIndex?: (index: number, isManualSeek?: boolean) => void;
  onHoverTokenIndex?: (index: number | null) => void;
  onUpdateSettings?: (newSettings: Partial<PrompterSettings>) => void;
  onRewindLine?: () => void;
  onAdvanceLine?: () => void;
}

const PrompterScreenComponent: React.FC<PrompterScreenProps> = ({
  lines,
  tokens,
  chapters = [],
  currentSpokenTokenIndex,
  speechMatchCount,
  manualJumpRevision,
  resetRevision,
  isSettingsOpen = false,
  hasSpokenStarted,
  isPlaying,
  audioVolume = 0,
  settings,
  onUpdateProgress,
  onSelectTokenIndex,
  onSyncGuideTokenIndex,
  onHoverTokenIndex,
  onUpdateSettings,
  onRewindLine,
  onAdvanceLine,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentTrackRef = useRef<HTMLDivElement>(null);
  const tokenElementsRef = useRef<(HTMLSpanElement | null)[]>([]);
  const sentenceElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());

  // Pre-calculate line height in px for accurate positioning
  const lineHeightPx = Math.round(settings.fontSize * settings.lineHeight);
  const lineHeightPxRef = useRef<number>(lineHeightPx);
  lineHeightPxRef.current = lineHeightPx;
  // 시선을 한눈에 잡아주는 넉넉한 방송국형 포커스 가이드라인 높이 (약 1.65줄 + 여유 패딩)
  const shadedBandHeight = Math.round(lineHeightPx * 1.65 + 24);

  // Broadcast Predictive Continuous Scroll Engine Refs
  const scrollYRef = useRef<number>(0);
  const velocityRef = useRef<number>(0);
  const confirmedTargetYRef = useRef<number>(0);
  const predictedTargetYRef = useRef<number>(0);
  const maxSafeCeilingYRef = useRef<number>(0);
  const manualTargetYRef = useRef<number>(0);
  const isGlidingManualRef = useRef<boolean>(false);
  const shouldSyncGuideOnGlideEndRef = useRef<boolean>(false);

  // Real-time Speaker Pace Prediction Refs (px/sec)
  const predictedSpeedRef = useRef<number>(Math.max(28, lineHeightPx * 0.40));
  const lastMatchTimeRef = useRef<number>(0);
  const lastActiveVoiceTimeRef = useRef<number>(0);
  const lastConfirmedYRef = useRef<number>(0);

  const lastSyncedSentenceRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const lastReportedProgressRef = useRef<number>(-1);
  const currentTokenIdxRef = useRef<number>(currentSpokenTokenIndex);
  currentTokenIdxRef.current = currentSpokenTokenIndex;
  const audioVolumeRef = useRef<number>(audioVolume);
  audioVolumeRef.current = audioVolume;
  const manualSyncTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Trim stale DOM element refs when script changes
  useEffect(() => {
    tokenElementsRef.current.length = tokens.length;
  }, [tokens]);

  // Clean up debounce timer on unmount
  useEffect(() => {
    return () => {
      if (manualSyncTimerRef.current) clearTimeout(manualSyncTimerRef.current);
    };
  }, []);

  // Track microphone vocal activity so continuous predictive glide stays alive while speaking
  useEffect(() => {
    if (audioVolume > 5) {
      lastActiveVoiceTimeRef.current = performance.now();
    }
  }, [audioVolume]);

  // UI state
  const [isChapterDrawerOpen, setIsChapterDrawerOpen] = useState(false);
  const [hoveredSentenceIdx, setHoveredSentenceIdx] = useState<number | null>(null);

  // Clear hovered highlight once playback starts and speaker begins
  useEffect(() => {
    if (isPlaying && hasSpokenStarted) {
      setHoveredSentenceIdx(null);
      if (onHoverTokenIndex) {
        onHoverTokenIndex(null);
      }
    }
  }, [isPlaying, hasSpokenStarted, onHoverTokenIndex]);

  // Helper: get un-scrolled document Y coordinate that centers a given DOM element at the reading guide line
  const getElementTargetY = useCallback(
    (el: HTMLElement): number => {
      const viewport = viewportRef.current;
      if (!viewport) return 0;
      const guideY = viewport.clientHeight * (settings.guidePosition / 100);
      const viewportRect = viewport.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const visualCenterY = elRect.top + elRect.height / 2 - viewportRect.top;
      return Math.max(0, scrollYRef.current + (visualCenterY - guideY));
    },
    [settings.guidePosition]
  );

  /**
   * Compute continuous target scrollY and strict unread-text ceiling for a token:
   * - confirmedY: 현재 읽고 있는 문장/줄이 가이드라인 안에 안정적으로 머물도록 진행률을 계산하며,
   *   문장(또는 줄)을 다 읽는 순간 다음 읽어야 할 문장(nextSentenceY)이 정확히 가이드라인 중앙에 오도록 전환합니다.
   * - safeCeilingY: 아직 읽지 않은 다음 줄/다음 문장(hardBoundaryY)을 절대 넘지 않도록 엄격히 잠가서,
   *   읽지 않은 문장이 가이드라인 위로 먼저 지나가 버리는 현상을 100% 차단합니다.
   */
  const computeTargetBoundsForToken = useCallback(
    (
      tokenIdx: number,
      includeIntraLineProgress: boolean
    ): { confirmedY: number; safeCeilingY: number } | null => {
      const viewport = viewportRef.current;
      if (!viewport || tokens.length === 0) return null;

      const clampedIdx = Math.max(0, Math.min(tokens.length - 1, tokenIdx));
      const tokenEl = tokenElementsRef.current[clampedIdx];
      const tok = tokens[clampedIdx];
      const sentenceEl = tok ? sentenceElementsRef.current.get(tok.sentenceIndex) : null;
      const baseEl = tokenEl || sentenceEl;

      if (!baseEl) return null;

      const currentRowY = getElementTargetY(baseEl);

      if (!includeIntraLineProgress || !tokenEl) {
        return {
          confirmedY: currentRowY,
          safeCeilingY: currentRowY,
        };
      }

      // Find the start of the current visual row and the start of the next visual row
      let rowStartIdx = clampedIdx;
      while (rowStartIdx > 0) {
        const prevEl = tokenElementsRef.current[rowStartIdx - 1];
        if (!prevEl || Math.abs(getElementTargetY(prevEl) - currentRowY) > 10) {
          break;
        }
        rowStartIdx--;
      }

      let nextRowStartIdx = -1;
      let nextRowY = currentRowY + lineHeightPx;
      for (let i = clampedIdx + 1; i < Math.min(tokens.length, clampedIdx + 25); i++) {
        const nextEl = tokenElementsRef.current[i];
        if (nextEl) {
          const y = getElementTargetY(nextEl);
          if (y > currentRowY + 10) {
            nextRowStartIdx = i;
            nextRowY = y;
            break;
          }
        }
      }

      const rowEndIdx = nextRowStartIdx !== -1 ? nextRowStartIdx : tokens.length;
      const tokensInRow = Math.max(1, rowEndIdx - rowStartIdx);
      const wordOrderInRow = clampedIdx - rowStartIdx; // 0-indexed within current row

      // 1. 현재 문장의 경계 및 마지막 유효 어절 인덱스 계산
      const currentSentenceIdx = tok.sentenceIndex;
      let sentenceEndIdx = clampedIdx;
      while (
        sentenceEndIdx + 1 < tokens.length &&
        tokens[sentenceEndIdx + 1].sentenceIndex === currentSentenceIdx
      ) {
        sentenceEndIdx++;
      }

      // 문장 내 마지막 비지문 어절
      let lastNonParenSentenceTokenIdx = sentenceEndIdx;
      while (lastNonParenSentenceTokenIdx > rowStartIdx && tokens[lastNonParenSentenceTokenIdx]?.isParenthetical) {
        lastNonParenSentenceTokenIdx--;
      }

      const isAtSentenceEnd = clampedIdx >= lastNonParenSentenceTokenIdx;

      // 2. 다음 문장의 첫 번째 어절 및 DOM 위치 확인 (첫 번째 어절 span 우선 타겟팅)
      let nextSentenceFirstTokenIdx = -1;
      for (let i = sentenceEndIdx + 1; i < tokens.length; i++) {
        if (tokens[i].sentenceIndex > currentSentenceIdx && !tokens[i].isParenthetical) {
          nextSentenceFirstTokenIdx = i;
          break;
        }
      }

      let nextSentenceY = -1;
      if (nextSentenceFirstTokenIdx !== -1) {
        const nextTokenEl = tokenElementsRef.current[nextSentenceFirstTokenIdx];
        const nextSentenceEl = sentenceElementsRef.current.get(tokens[nextSentenceFirstTokenIdx].sentenceIndex);
        const nextTargetEl = nextTokenEl || nextSentenceEl;
        if (nextTargetEl) {
          nextSentenceY = getElementTargetY(nextTargetEl);
        }
      }

      const isLastRowOfSentence = rowEndIdx > lastNonParenSentenceTokenIdx;
      const hasNextRow = nextRowStartIdx !== -1 && nextRowY > currentRowY;
      const hasNextSentence = nextSentenceY > currentRowY;

      // [핵심 1: 지금 말하는 문장이 끝나면, 다음에 읽어야 할 문장(nextSentenceY)을 정확히 가이드라인 중앙에 배치하고 그 이상 절대 넘어가지 않음]
      if (isAtSentenceEnd) {
        if (hasNextSentence) {
          return {
            confirmedY: nextSentenceY,
            safeCeilingY: nextSentenceY, // 읽지 않은 다음 문장이 가이드라인 위로 절대 넘어가지 않도록 하드 상한선 고정
          };
        }
        // 마지막 문장 끝: 화면 밖 빈 공간으로 넘어가지 않고 현재 줄에 정지
        return {
          confirmedY: currentRowY,
          safeCeilingY: currentRowY,
        };
      }

      // [핵심 2: 긴 문장 내에서 한 줄이 끝나면, 바로 다음 줄(nextRowY)을 정확히 가이드라인 중앙에 배치하고 그 이상 넘어가지 않음]
      const isAtRowEnd = clampedIdx >= rowEndIdx - 1;
      if (isAtRowEnd && hasNextRow) {
        return {
          confirmedY: nextRowY,
          safeCeilingY: nextRowY, // 아직 읽지 않은 다음 줄이 가이드라인을 넘지 않도록 고정
        };
      }

      // [핵심 3: 현재 줄 내부를 읽고 있는 동안]
      // 현재 읽고 있는 줄이 가이드라인 안에 머무르면서 부드럽게 전진하되,
      // 아직 읽지 않은 다음 줄/문장의 중앙(hardBoundaryY)은 절대로 넘지 않도록 엄격히 제한합니다.
      const hardBoundaryY = isLastRowOfSentence
        ? hasNextSentence
          ? nextSentenceY
          : currentRowY
        : hasNextRow
        ? nextRowY
        : currentRowY;

      const availableSpan = Math.max(0, hardBoundaryY - currentRowY);
      const progressFraction = Math.min(0.85, (wordOrderInRow + 0.5) / Math.max(1, tokensInRow));
      const confirmedY = currentRowY + progressFraction * availableSpan * 0.72;
      // 단어 사이를 부드럽게 이어주되, 절대로 다음 읽지 않은 줄/문장(hardBoundaryY)을 넘지 못함
      const safeCeilingY = Math.min(hardBoundaryY, confirmedY + Math.min(availableSpan * 0.25, lineHeightPx * 0.30));

      return { confirmedY, safeCeilingY };
    },
    [tokens, getElementTargetY, lineHeightPx]
  );

  // Helper: find which token row / sentence is currently sitting at the reading guide line
  const findTokenAtGuideLine = useCallback((): { sentenceIndex: number; tokenIndex: number } | null => {
    const viewport = viewportRef.current;
    if (!viewport || tokens.length === 0) return null;

    const guideY = viewport.clientHeight * (settings.guidePosition / 100);
    const viewportRect = viewport.getBoundingClientRect();

    // 긴 다중 줄 문장에서도 정확히 가이드라인에 걸린 줄의 첫 어절을 찾기 위해 토큰 단위 스캔 우선 적용
    let closestTokenIdx = -1;
    let minDistance = Infinity;

    for (let i = 0; i < tokens.length; i++) {
      const el = tokenElementsRef.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const centerY = rect.top + rect.height / 2 - viewportRect.top;
      const dist = Math.abs(centerY - guideY);
      // 같은 줄(y 차이가 10px 이내)이라면 줄의 앞쪽 어절을 유지
      if (dist + 6 < minDistance) {
        minDistance = dist;
        closestTokenIdx = i;
      }
    }

    if (closestTokenIdx !== -1 && tokens[closestTokenIdx]) {
      return {
        sentenceIndex: tokens[closestTokenIdx].sentenceIndex,
        tokenIndex: closestTokenIdx,
      };
    }

    // Fallback: sentenceElementsRef scan
    let closestSentenceIdx = -1;
    minDistance = Infinity;
    sentenceElementsRef.current.forEach((el, sIdx) => {
      const rect = el.getBoundingClientRect();
      const centerY = rect.top + rect.height / 2 - viewportRect.top;
      const dist = Math.abs(centerY - guideY);
      if (dist < minDistance) {
        minDistance = dist;
        closestSentenceIdx = sIdx;
      }
    });

    if (closestSentenceIdx !== -1) {
      const matchingLine = lines.find((l) => l.sentenceIndex === closestSentenceIdx);
      if (matchingLine && matchingLine.tokens.length > 0) {
        return {
          sentenceIndex: closestSentenceIdx,
          tokenIndex: matchingLine.tokens[0].index,
        };
      }
    }
    return null;
  }, [lines, tokens, settings.guidePosition]);

  // 1-A. Handle explicit Reset (R key, Reset button, Start Prompter, Script change)
  useEffect(() => {
    const lh = lineHeightPxRef.current;
    scrollYRef.current = 0;
    confirmedTargetYRef.current = 0;
    predictedTargetYRef.current = 0;
    maxSafeCeilingYRef.current = 0;
    manualTargetYRef.current = 0;
    velocityRef.current = 0;
    lastConfirmedYRef.current = 0;
    lastMatchTimeRef.current = 0;
    lastReportedProgressRef.current = -1;
    lastSyncedSentenceRef.current = 0;
    predictedSpeedRef.current = Math.max(28, lh * 0.40);
    isGlidingManualRef.current = false;
    shouldSyncGuideOnGlideEndRef.current = false;
    if (contentTrackRef.current) {
      contentTrackRef.current.style.transform = `translate3d(0, 0px, 0)`;
    }

    // 대본 맨 앞에 챕터 제목(# ...)이나 빈 줄이 있는 경우에도
    // 첫 번째로 읽어야 할 문장(token 0)이 가이드라인 정중앙에 위치하도록 초기 정렬
    const rafId = requestAnimationFrame(() => {
      if (isGlidingManualRef.current || currentTokenIdxRef.current !== 0) return;
      const bounds = computeTargetBoundsRef.current(0, false);
      const viewport = viewportRef.current;
      const track = contentTrackRef.current;
      if (!bounds || !viewport || !track) return;

      const maxScrollY = Math.max(0, track.scrollHeight - viewport.clientHeight);
      const initialY = Math.max(0, Math.min(maxScrollY, bounds.confirmedY));
      scrollYRef.current = initialY;
      confirmedTargetYRef.current = initialY;
      predictedTargetYRef.current = initialY;
      maxSafeCeilingYRef.current = initialY;
      lastConfirmedYRef.current = initialY;
      track.style.transform = `translate3d(0, -${initialY.toFixed(2)}px, 0)`;
    });
    return () => cancelAnimationFrame(rafId);
  }, [resetRevision]);

  const computeTargetBoundsRef = useRef(computeTargetBoundsForToken);
  computeTargetBoundsRef.current = computeTargetBoundsForToken;

  // 1-B. Handle explicit manual jumps (Left Arrow 1-sentence rewind, Right Arrow advance, Mouse click start, Chapter jump)
  useEffect(() => {
    if (manualJumpRevision === 0) return;

    const targetTokenIdx = currentTokenIdxRef.current;
    const bounds = computeTargetBoundsRef.current(targetTokenIdx, false);
    if (bounds !== null) {
      const viewport = viewportRef.current;
      const track = contentTrackRef.current;
      const maxScrollY = viewport && track ? Math.max(0, track.scrollHeight - viewport.clientHeight) : bounds.confirmedY;
      const clampedY = Math.max(0, Math.min(maxScrollY, bounds.confirmedY));

      manualTargetYRef.current = clampedY;
      confirmedTargetYRef.current = clampedY;
      predictedTargetYRef.current = clampedY;
      maxSafeCeilingYRef.current = clampedY;
      lastConfirmedYRef.current = clampedY;
      lastMatchTimeRef.current = 0;
      shouldSyncGuideOnGlideEndRef.current = false;
      isGlidingManualRef.current = true;
      velocityRef.current = 0;
    }
  }, [manualJumpRevision]);

  // 1-C. Re-anchor scroll position when typography/layout settings or viewport size change mid-script
  useEffect(() => {
    const reanchorToCurrentToken = () => {
      if (isGlidingManualRef.current || currentTokenIdxRef.current <= 0) return;
      const bounds = computeTargetBoundsForToken(currentTokenIdxRef.current, false);
      const viewport = viewportRef.current;
      const track = contentTrackRef.current;
      if (!bounds || !viewport || !track) return;

      const maxScrollY = Math.max(0, track.scrollHeight - viewport.clientHeight);
      const clampedY = Math.max(0, Math.min(maxScrollY, bounds.confirmedY));
      scrollYRef.current = clampedY;
      confirmedTargetYRef.current = clampedY;
      predictedTargetYRef.current = clampedY;
      maxSafeCeilingYRef.current = clampedY;
      lastConfirmedYRef.current = clampedY;
      track.style.transform = `translate3d(0, -${clampedY.toFixed(2)}px, 0)`;
    };

    const rafId = requestAnimationFrame(reanchorToCurrentToken);
    window.addEventListener('resize', reanchorToCurrentToken);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', reanchorToCurrentToken);
    };
  }, [
    settings.fontSize,
    settings.lineHeight,
    settings.marginHorizontal,
    settings.guidePosition,
    computeTargetBoundsForToken,
    lineHeightPx,
  ]);

  // 2. When speech recognition matches spoken words: update speaker pace estimation & continuous target bounds (forward-only)
  useEffect(() => {
    if (!hasSpokenStarted || speechMatchCount === 0 || isGlidingManualRef.current) return;

    const now = performance.now();
    lastActiveVoiceTimeRef.current = now;

    const bounds = computeTargetBoundsForToken(currentSpokenTokenIndex, true);
    if (!bounds) return;

    // Forward-only update of confirmed target & safe ceiling
    if (bounds.confirmedY > confirmedTargetYRef.current) {
      const deltaY = bounds.confirmedY - lastConfirmedYRef.current;
      const dtSec = lastMatchTimeRef.current > 0 ? (now - lastMatchTimeRef.current) / 1000 : 0;

      // 화자의 실제 읽는 속도(px/sec)를 안정적인 저주파 지수이동평균(EMA, 85:15)으로 실시간 추정
      // 순간적인 단어 인식 폭주나 일시정지에 의한 급가속/급감속을 원천 차단하고 차분한 순항 속도를 유지합니다.
      if (dtSec >= 0.10 && dtSec <= 3.5 && deltaY > 1) {
        const clampedDelta = Math.min(deltaY, lineHeightPx * 1.1);
        const minNaturalSpeed = lineHeightPx * 0.28; // 최저 순항 하한 (~19px/s)
        const maxNaturalSpeed = lineHeightPx * 0.65; // 최고 순항 상한 (~44px/s)
        const instantSpeed = Math.min(maxNaturalSpeed, Math.max(minNaturalSpeed, clampedDelta / dtSec));
        predictedSpeedRef.current = predictedSpeedRef.current * 0.85 + instantSpeed * 0.15;
      }

      confirmedTargetYRef.current = bounds.confirmedY;
      lastConfirmedYRef.current = bounds.confirmedY;
      lastMatchTimeRef.current = now;
    }

    if (bounds.safeCeilingY > maxSafeCeilingYRef.current) {
      maxSafeCeilingYRef.current = bounds.safeCeilingY;
    }
  }, [speechMatchCount, currentSpokenTokenIndex, hasSpokenStarted, computeTargetBoundsForToken, lineHeightPx]);

  // 3. Broadcast Studio Ultra-Fluid Continuous Conveyor Scroll Engine (60/120fps GPU translate3d)
  useEffect(() => {
    let lastTime = performance.now();
    let frameCount = 0;

    const scrollLoop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      frameCount++;

      const viewport = viewportRef.current;
      const track = contentTrackRef.current;

      if (viewport && track) {
        const maxScrollY = Math.max(0, track.scrollHeight - viewport.clientHeight);

        if (isGlidingManualRef.current) {
          // Smooth studio camera glide when user presses ← (한 문장 위로), clicks a starting sentence, or uses mouse wheel / PageUp / PageDown
          const clampedManualTarget = Math.max(0, Math.min(maxScrollY, manualTargetYRef.current));
          manualTargetYRef.current = clampedManualTarget;
          const diff = clampedManualTarget - scrollYRef.current;
          if (Math.abs(diff) > 0.6) {
            scrollYRef.current = Math.max(
              0,
              Math.min(maxScrollY, scrollYRef.current + diff * Math.min(1, dt * 18))
            );
            confirmedTargetYRef.current = clampedManualTarget;
            predictedTargetYRef.current = clampedManualTarget;
          } else {
            scrollYRef.current = clampedManualTarget;
            confirmedTargetYRef.current = clampedManualTarget;
            predictedTargetYRef.current = clampedManualTarget;
            maxSafeCeilingYRef.current = clampedManualTarget;
            lastConfirmedYRef.current = clampedManualTarget;
            isGlidingManualRef.current = false;

            if (maxScrollY > 0) {
              const pct = Math.min(100, Math.max(0, (scrollYRef.current / maxScrollY) * 100));
              lastReportedProgressRef.current = pct;
              onUpdateProgress(pct);
            }

            // 마우스 휠 / PageUp / PageDown 등 자유 수동 스크롤 완료 시에만 가이드라인 위치의 어절과 동기화
            if (shouldSyncGuideOnGlideEndRef.current) {
              shouldSyncGuideOnGlideEndRef.current = false;
              const guideHit = findTokenAtGuideLine();
              if (guideHit) {
                lastSyncedSentenceRef.current = guideHit.sentenceIndex;
                if (onSyncGuideTokenIndex) {
                  onSyncGuideTokenIndex(guideHit.tokenIndex, true);
                }
              }
            }
          }
        } else if (isPlaying) {
          if (!settings.voiceTracking) {
            // [수동 연속 스크롤 모드 (음성 동조 OFF 시)]: 설정된 속도로 일정하게 상승
            const desiredVelocity = settings.scrollSpeed * 2.0;
            const inertiaFactor = Math.min(1, dt * 3.5);
            velocityRef.current = Math.max(
              0,
              velocityRef.current + (desiredVelocity - velocityRef.current) * inertiaFactor
            );
            scrollYRef.current = Math.max(
              0,
              Math.min(maxScrollY, scrollYRef.current + velocityRef.current * dt)
            );
            // 수동 모드 도중 음성 동조 ON으로 전환해도 자연스럽게 이어지도록 목표 위치 동기화
            confirmedTargetYRef.current = scrollYRef.current;
            predictedTargetYRef.current = scrollYRef.current;
            maxSafeCeilingYRef.current = scrollYRef.current;
            lastConfirmedYRef.current = scrollYRef.current;
          } else {
            // [방송 스튜디오급 저크 프리(Jerk-Free) 엄격 상한선 스크롤 엔진]:
            // - 읽어야 할 문장을 부드럽게 가이드라인 중앙으로 이동시키되,
            //   아직 읽지 않은 다음 문장(maxSafeCeilingY)은 물리 감속 곡선(√(2·a·d))으로 완벽히 잠가
            //   절대로 가이드라인 위로 넘어가지 않도록 보장합니다.
            if (!hasSpokenStarted) {
              velocityRef.current = 0;
            } else {
              const timeSinceVoice = Math.min(
                now - lastActiveVoiceTimeRef.current,
                now - globalAudioState.lastVoiceTime
              );
              const isSpeakerActivelyReading =
                timeSinceVoice < 2200 || audioVolumeRef.current > 4 || globalAudioState.volume > 4;

              // 1. 현재 발화 목표 및 미발화 하드 상한선까지의 남은 거리 계산
              const gapToConfirmed = confirmedTargetYRef.current - scrollYRef.current;
              const headroomToCeiling = Math.max(0, maxSafeCeilingYRef.current - scrollYRef.current);

              const maxAccel = lineHeightPx * 0.70;
              const maxDecel = lineHeightPx * 0.85;
              const maxSafeVelocity = lineHeightPx * 0.75;

              let desiredVelocity = 0;

              if (headroomToCeiling > 0.4) {
                // 물리 감속 곡선: 남은 거리(headroomToCeiling)에서 maxDecel로 부드럽게 0에 안착하는 최대 속도 (v = √(2ad))
                const brakingLimitVelocity = Math.sqrt(2 * maxDecel * headroomToCeiling);

                if (gapToConfirmed > 0.5) {
                  // 읽어야 할 목표 위치(confirmedTargetY)가 아직 아래에 있는 경우:
                  // 화자 낭독 속도에 맞춘 부드러운 추종으로 가이드라인 중앙까지 이동
                  const followSpeed = predictedSpeedRef.current * 0.75 + gapToConfirmed * 1.15;
                  desiredVelocity = Math.min(maxSafeVelocity, followSpeed, brakingLimitVelocity);
                } else if (isSpeakerActivelyReading) {
                  // 현재 확인된 위치에 도달했지만 아직 줄 내부를 계속 읽는 중:
                  // 미발화 상한선(hardBoundaryY)까지만 아주 잔잔하게 유영하며, 상한선 도달 시 부드럽게 정지
                  const gentleCruise = predictedSpeedRef.current * 0.45;
                  desiredVelocity = Math.min(maxSafeVelocity, gentleCruise, brakingLimitVelocity);
                } else {
                  desiredVelocity = 0;
                }
              } else {
                // 아직 읽지 않은 다음 문장이 이미 가이드라인 중앙에 정확히 위치함 -> 완전 정지하여 발화 대기
                desiredVelocity = 0;
              }

              // 2. 물리적 가속도/감속도 상한선 (Jerk-Free Acceleration Limiter)
              if (desiredVelocity > velocityRef.current) {
                velocityRef.current = Math.min(desiredVelocity, velocityRef.current + maxAccel * dt);
              } else {
                // 상한선 근접 시 오버슈트를 0px로 막기 위해 brakingLimit 이하로 즉시 안전 감속
                const hardCap = headroomToCeiling > 0.4 ? Math.sqrt(2 * maxDecel * headroomToCeiling) : 0;
                const steppedDown = Math.max(desiredVelocity, velocityRef.current - maxDecel * dt);
                velocityRef.current = Math.min(steppedDown, Math.max(desiredVelocity, hardCap));
              }

              // 3. 스크롤 위치 적용 (maxSafeCeilingY 절대 초과 불가)
              if (velocityRef.current > 0.05 && headroomToCeiling > 0.3) {
                const nextY = Math.min(
                  maxSafeCeilingYRef.current,
                  scrollYRef.current + velocityRef.current * dt
                );
                scrollYRef.current = Math.max(0, Math.min(maxScrollY, nextY));
              } else if (headroomToCeiling <= 0.3) {
                velocityRef.current = 0;
              }
            }
          }
        } else {
          // 일시정지 시 부드럽게 정지
          velocityRef.current *= Math.max(0, 1 - dt * 8);
          if (velocityRef.current > 0.4) {
            scrollYRef.current = Math.max(
              0,
              Math.min(maxScrollY, scrollYRef.current + velocityRef.current * dt)
            );
          } else {
            velocityRef.current = 0;
          }
        }

        // Apply GPU-accelerated sub-pixel transform
        track.style.transform = `translate3d(0, -${scrollYRef.current.toFixed(2)}px, 0)`;

        // Periodically update progress bar & manual scroll sentence index
        if (frameCount % 16 === 0) {
          if (maxScrollY > 0) {
            const pct = Math.min(100, Math.max(0, (scrollYRef.current / maxScrollY) * 100));
            if (Math.abs(pct - lastReportedProgressRef.current) >= 0.4) {
              lastReportedProgressRef.current = pct;
              onUpdateProgress(pct);
            }
          }

          // 수동 스크롤 모드(음성 동조 OFF)일 때만 스크롤 위치로 현재 문장 인덱스 동기화
          if (!settings.voiceTracking) {
            const guideHit = findTokenAtGuideLine();
            if (guideHit && guideHit.sentenceIndex !== lastSyncedSentenceRef.current) {
              lastSyncedSentenceRef.current = guideHit.sentenceIndex;
              if (onSyncGuideTokenIndex) {
                onSyncGuideTokenIndex(guideHit.tokenIndex);
              }
            }
          }
        }
      }

      animFrameRef.current = requestAnimationFrame(scrollLoop);
    };

    animFrameRef.current = requestAnimationFrame(scrollLoop);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [
    isPlaying,
    hasSpokenStarted,
    settings.voiceTracking,
    settings.scrollSpeed,
    lineHeightPx,
    onUpdateProgress,
    findTokenAtGuideLine,
    onSyncGuideTokenIndex,
    computeTargetBoundsForToken,
  ]);

  // 4. Mouse Wheel and PageUp/PageDown handler: allows manual scrolling anywhere on the screen
  const performManualScrollDelta = useCallback(
    (deltaPixels: number) => {
      const viewport = viewportRef.current;
      const track = contentTrackRef.current;
      if (!viewport || !track) return;

      const maxScrollY = Math.max(0, track.scrollHeight - viewport.clientHeight);
      const currentManualBase = isGlidingManualRef.current ? manualTargetYRef.current : scrollYRef.current;
      const nextY = Math.max(0, Math.min(maxScrollY, currentManualBase + deltaPixels));

      manualTargetYRef.current = nextY;
      confirmedTargetYRef.current = nextY;
      predictedTargetYRef.current = nextY;
      maxSafeCeilingYRef.current = nextY;
      lastConfirmedYRef.current = nextY;
      velocityRef.current = 0;
      shouldSyncGuideOnGlideEndRef.current = true;
      isGlidingManualRef.current = true;

      // Fallback debounce sync in case delta is tiny and glide finishes immediately
      if (manualSyncTimerRef.current) {
        clearTimeout(manualSyncTimerRef.current);
      }
      manualSyncTimerRef.current = setTimeout(() => {
        if (!isGlidingManualRef.current) {
          const guideHit = findTokenAtGuideLine();
          if (guideHit && onSyncGuideTokenIndex) {
            lastSyncedSentenceRef.current = guideHit.sentenceIndex;
            onSyncGuideTokenIndex(guideHit.tokenIndex, true);
          }
        }
      }, 220);
    },
    [findTokenAtGuideLine, onSyncGuideTokenIndex, lineHeightPx]
  );

  // Global window wheel event listener to ensure mouse wheel works anywhere on screen
  useEffect(() => {
    const handleGlobalWheel = (e: WheelEvent) => {
      if (isSettingsOpen) return;

      // Don't intercept scroll inside drawer or modals if they are scrollable
      const target = e.target as HTMLElement;
      if (target?.closest?.('.overflow-y-auto')) {
        return;
      }

      e.preventDefault();
      // Apply intuitive wheel delta with sensible scaling & mode normalization
      let delta = e.deltaY;
      if (e.deltaMode === 1) {
        delta *= lineHeightPx;
      } else if (e.deltaMode === 2) {
        delta *= (viewportRef.current?.clientHeight || 600);
      }
      performManualScrollDelta(delta * 0.95);
    };

    window.addEventListener('wheel', handleGlobalWheel, { capture: true, passive: false });
    return () => {
      window.removeEventListener('wheel', handleGlobalWheel, { capture: true });
    };
  }, [performManualScrollDelta, lineHeightPx, isSettingsOpen]);

  // PageUp / PageDown keyboard handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isSettingsOpen) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;

      const isPageUp = e.key === 'PageUp' || e.code === 'PageUp' || e.key === 'Prior';
      const isPageDown = e.key === 'PageDown' || e.code === 'PageDown' || e.key === 'Next';

      if (isPageUp || isPageDown) {
        e.preventDefault();
        e.stopPropagation();
        const viewport = viewportRef.current;
        const pageSize = viewport ? viewport.clientHeight * 0.75 : 450;
        const delta = isPageUp ? -pageSize : pageSize;
        performManualScrollDelta(delta);
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [performManualScrollDelta, isSettingsOpen]);

  // Theme styles
  const getThemeClass = () => {
    switch (settings.theme) {
      case 'dark-yellow':
        return 'bg-black text-yellow-400';
      case 'dark-green':
        return 'bg-black text-emerald-400';
      case 'light':
        return 'bg-white text-gray-900';
      case 'dark-white':
      default:
        return 'bg-black text-white';
    }
  };

  // Transform for mirror mode
  const mirrorStyle: React.CSSProperties = {
    transform: `scale(${settings.mirrorHorizontal ? -1 : 1}, ${settings.mirrorVertical ? -1 : 1})`,
    transformOrigin: 'center center',
  };

  // Guide line adjustment handlers
  const adjustGuidePosition = (delta: number) => {
    if (!onUpdateSettings) return;
    const newPos = Math.min(65, Math.max(15, settings.guidePosition + delta));
    onUpdateSettings({ guidePosition: newPos });
  };

  return (
    <div
      ref={viewportRef}
      className={`relative w-full h-screen overflow-hidden select-none ${getThemeClass()}`}
    >
      {/* 강사가 아직 첫 발화를 시작하기 전 안내 배너 */}
      {isPlaying && settings.voiceTracking && !hasSpokenStarted && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-950/90 border border-blue-500/60 text-blue-200 text-xs font-medium shadow-xl backdrop-blur-md">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          <span>대본을 읽기 시작하시면 그때부터 읽는 속도에 맞춰 스크롤됩니다 (읽지 않은 부분은 절대 먼저 넘어가지 않습니다)</span>
        </div>
      )}

      {/* 1. 읽는 위치의 대형 포커스 가이드라인 영역 (Enlarged Broadcast Focus Guide Band) */}
      {settings.showGuideBar && (
        <div
          className="absolute left-0 right-0 z-20 pointer-events-none flex items-center transition-all duration-300 ease-out"
          style={{
            top: `${settings.guidePosition}%`,
            transform: 'translateY(-50%)',
            height: `${shadedBandHeight}px`,
            paddingLeft: `${Math.max(2, settings.marginHorizontal - 3)}%`,
            paddingRight: `${Math.max(2, settings.marginHorizontal - 3)}%`,
          }}
        >
          <div
            className={`w-full h-full rounded-2xl border-y-2 border-l-[6px] border-r-[6px] shadow-[0_0_34px_rgba(59,130,246,0.24)] ${
              settings.theme === 'light'
                ? 'bg-blue-500/[0.12] border-y-blue-500/50 border-l-blue-600 border-r-blue-600'
                : 'bg-blue-500/[0.16] border-y-blue-400/55 border-l-blue-500 border-r-blue-500'
            }`}
          />
        </div>
      )}

      {/* 2. 읽는 위치 표시 인디케이터 및 문장 이동 버튼 (음영 줄 위쪽에 위치하여 글씨를 가리지 않음) */}
      {settings.showGuideBar && (
        <div
          className="absolute left-0 right-0 z-30 pointer-events-none flex items-center transition-all duration-300 ease-out"
          style={{ top: `${settings.guidePosition}%` }}
        >
          {/* 좌측 대형 시선 앵커 화살표 */}
          <div className="absolute left-3 -translate-y-1/2 text-blue-400 font-bold text-2xl leading-none drop-shadow-[0_0_8px_rgba(59,130,246,0.8)]">
            ▶
          </div>

          {/* 좌측 마커 & 위치 조절 버튼 — 스크롤이 시작되면 대본 글씨를 가리지 않도록 자동으로 숨김 */}
          <div
            className={`absolute left-4 flex items-center gap-2 bg-[#141418]/95 border border-blue-500/50 text-white text-xs px-3 py-1 rounded-full shadow-xl backdrop-blur-md transition-opacity duration-300 ${
              isPlaying && (!settings.voiceTracking || hasSpokenStarted)
                ? 'opacity-0 pointer-events-none'
                : 'opacity-100 pointer-events-auto'
            }`}
            style={{
              bottom: `${Math.round(shadedBandHeight / 2 + 10)}px`,
            }}
          >
            <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></span>
            <span className="font-semibold text-blue-300">읽는 위치 ({settings.guidePosition}%)</span>
            <div className="flex items-center gap-0.5 ml-1 border-l border-gray-700 pl-1.5">
              <button
                onClick={() => adjustGuidePosition(-5)}
                className="p-0.5 hover:text-blue-400 text-gray-400 transition-colors"
                title="읽는 위치 위로 올리기"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => adjustGuidePosition(5)}
                className="p-0.5 hover:text-blue-400 text-gray-400 transition-colors"
                title="읽는 위치 아래로 내리기"
              >
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* NG 대처 한 문장 위로 / 앞으로 버튼 */}
            {onRewindLine && (
              <button
                onClick={onRewindLine}
                className="ml-2 pl-2 border-l border-gray-700 flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 transition-colors"
                title="NG 발생 시 한 문장 위로 이동 (단축키: ← 왼쪽 화살표)"
              >
                <RotateCcw className="w-3 h-3" />
                <span>한 문장 위로 (←)</span>
              </button>
            )}
            {onAdvanceLine && (
              <button
                onClick={onAdvanceLine}
                className="ml-1.5 pl-1.5 border-l border-gray-700 flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 transition-colors"
                title="한 문장 아래로 이동 (단축키: → 오른쪽 화살표)"
              >
                <FastForward className="w-3 h-3" />
                <span>다음 문장 (→)</span>
              </button>
            )}
          </div>

          {/* 우측 대형 시선 앵커 화살표 */}
          <div className="absolute right-3 -translate-y-1/2 text-blue-400 font-bold text-2xl leading-none drop-shadow-[0_0_8px_rgba(59,130,246,0.8)]">
            ◀
          </div>
        </div>
      )}

      {/* 우측 챕터 목차 버튼 (가이드바 숨김 시에도 항상 접근 가능) */}
      {chapters.length > 0 && (
        <div
          className="absolute right-4 z-30 pointer-events-auto flex items-center gap-1.5 transition-all duration-300"
          style={{
            top: `max(68px, calc(${settings.guidePosition}% - ${Math.round(shadedBandHeight / 2 + 38)}px))`,
          }}
        >
          <button
            onClick={() => setIsChapterDrawerOpen(!isChapterDrawerOpen)}
            className="flex items-center gap-1.5 px-3 py-1 bg-blue-600/80 hover:bg-blue-600 text-white text-xs font-semibold rounded-full shadow-lg backdrop-blur-md transition-all border border-blue-400/40"
            title="대본 챕터 목차 열기"
          >
            <List className="w-3.5 h-3.5" />
            <span>챕터 ({chapters.length})</span>
          </button>
        </div>
      )}

      {/* 3. 챕터 목차 슬라이드 드로어 (우측 퀵 점프 메뉴) */}
      {isChapterDrawerOpen && chapters.length > 0 && (
        <div className="absolute right-4 top-20 z-50 w-72 max-h-[75vh] bg-[#141418]/95 border border-blue-500/40 rounded-2xl shadow-2xl backdrop-blur-xl p-4 text-white flex flex-col pointer-events-auto animate-fade-in">
          <div className="flex items-center justify-between pb-3 border-b border-gray-800">
            <div className="flex items-center gap-2 text-sm font-bold text-blue-400">
              <Bookmark className="w-4 h-4" />
              <span>대본 챕터 목차</span>
            </div>
            <button
              onClick={() => setIsChapterDrawerOpen(false)}
              className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-y-auto flex-1 mt-2 space-y-1.5 pr-1">
            {chapters.map((chap, idx) => (
              <button
                key={chap.id}
                onClick={() => {
                  onSelectTokenIndex(chap.tokenIndex, false);
                  setIsChapterDrawerOpen(false);
                }}
                className="w-full text-left p-2.5 rounded-xl text-xs font-medium hover:bg-blue-600/20 hover:border-blue-500/40 border border-transparent text-gray-300 hover:text-white transition-all flex items-center justify-between group"
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="w-5 h-5 rounded-md bg-gray-800 group-hover:bg-blue-600/50 flex items-center justify-center font-mono text-[11px] text-gray-400 group-hover:text-white">
                    {idx + 1}
                  </span>
                  <span className="truncate">{chap.title}</span>
                </div>
                <FastForward className="w-3 h-3 text-gray-500 group-hover:text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 4. 메인 방송용 서브픽셀(Sub-pixel) 스크롤 트랙 */}
      <div
        style={{
          paddingLeft: `${settings.marginHorizontal}%`,
          paddingRight: `${settings.marginHorizontal}%`,
          ...mirrorStyle,
        }}
        className="w-full h-full"
      >
        <div
          ref={contentTrackRef}
          className="relative z-10 will-change-transform"
          style={{
            paddingTop: `calc(${settings.guidePosition}vh - ${Math.round(lineHeightPx / 2)}px)`,
            paddingBottom: `calc(${100 - settings.guidePosition + 25}vh)`,
            fontSize: `${settings.fontSize}px`,
            lineHeight: settings.lineHeight,
            fontWeight: 600,
            letterSpacing: '-0.02em',
            wordBreak: 'keep-all',
          }}
        >
          {tokens.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center py-12 opacity-60">
              <p className="text-2xl font-bold mb-2">대본 내용이 비어 있습니다</p>
              <p className="text-base font-normal">좌측 상단의 &apos;대본 편집&apos; 버튼을 눌러 발표 대본을 입력해 주세요.</p>
            </div>
          ) : (
            lines.map((line) => {
            // 1) 챕터 구분 헤더 라인
            if (line.isChapterHeading && line.chapterTitle) {
              return (
                <div
                  key={`chap-line-${line.lineIndex}`}
                  className="flex items-center gap-2 text-blue-400 font-bold text-base tracking-wide border-b border-blue-500/30 pb-1.5 mb-4 mt-6 select-none"
                >
                  <Bookmark className="w-4 h-4 text-blue-400 flex-shrink-0" />
                  <span>{line.chapterTitle}</span>
                </div>
              );
            }

            // 2) 빈 줄
            if (line.tokens.length === 0) {
              return <div key={`empty-${line.lineIndex}`} className="h-[0.55em]" />;
            }

            const isHovered = hoveredSentenceIdx === line.sentenceIndex;

            // 3) 실제 읽는 문장 라인 (마우스를 올려 시작 위치 지정 및 클릭 시 즉시 해당 문장으로 정렬)
            return (
              <div
                key={`line-${line.lineIndex}`}
                ref={(el) => {
                  if (el && line.sentenceIndex >= 0) {
                    sentenceElementsRef.current.set(line.sentenceIndex, el);
                  } else if (line.sentenceIndex >= 0) {
                    sentenceElementsRef.current.delete(line.sentenceIndex);
                  }
                }}
                onMouseEnter={() => {
                  setHoveredSentenceIdx(line.sentenceIndex);
                  if (onHoverTokenIndex) {
                    onHoverTokenIndex(line.tokens[0].index);
                  }
                }}
                onMouseLeave={() => {
                  setHoveredSentenceIdx((prev) => (prev === line.sentenceIndex ? null : prev));
                  if (onHoverTokenIndex) {
                    onHoverTokenIndex(null);
                  }
                }}
                onClick={() => {
                  // 마우스로 클릭한 문장을 즉시 읽는 위치에 올리고, 강사가 읽기 시작하면 그 부분부터 스크롤!
                  onSelectTokenIndex(line.tokens[0].index, true);
                }}
                className={`group relative cursor-pointer rounded-xl px-3 -mx-3 transition-colors duration-150 ${
                  isHovered
                    ? 'bg-emerald-500/[0.12] ring-1 ring-emerald-400/50'
                    : 'hover:bg-white/[0.04]'
                }`}
                style={{ marginBottom: `${Math.round(settings.fontSize * 0.32)}px` }}
              >
                {/* 마우스를 문장 위에 올렸을 때 뜨는 '이 위치부터 시작' 안내 배지 */}
                {isHovered && (
                  <div className="absolute -top-6 right-2 z-30 flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600/95 text-white text-[11px] font-sans font-semibold shadow-lg pointer-events-none">
                    <MousePointerClick className="w-3 h-3" />
                    <span>여기서부터 시작 (클릭)</span>
                  </div>
                )}

                {/* 토크형 촬영 화자 표시 배지 (예: [진행자], [출연자A]) */}
                {line.speakerLabel && (
                  <span
                    className="inline-block mr-[0.4em] px-2.5 py-0.5 rounded-lg border font-bold align-middle text-[0.78em] select-none"
                    style={{
                      color: line.color || '#60a5fa',
                      borderColor: line.color ? `${line.color}66` : 'rgba(96,165,250,0.4)',
                      backgroundColor: line.color ? `${line.color}18` : 'rgba(59,130,246,0.15)',
                    }}
                  >
                    {line.speakerLabel}
                  </span>
                )}

                {line.tokens.map((tok) => (
                  <span
                    key={`tok-${tok.index}`}
                    ref={(el) => (tokenElementsRef.current[tok.index] = el)}
                    className={`inline-block mr-[0.32em] px-0.5 rounded ${
                      tok.isParenthetical ? 'opacity-60 italic text-gray-400 font-normal' : 'opacity-95'
                    }`}
                    style={tok.color ? { color: tok.color } : undefined}
                  >
                    {tok.word}
                  </span>
                ))}
              </div>
            );
          })
          )}
        </div>
      </div>
    </div>
  );
};

export const PrompterScreen = React.memo(PrompterScreenComponent, (prev, next) => {
  return (
    prev.currentSpokenTokenIndex === next.currentSpokenTokenIndex &&
    prev.speechMatchCount === next.speechMatchCount &&
    prev.manualJumpRevision === next.manualJumpRevision &&
    prev.resetRevision === next.resetRevision &&
    prev.isSettingsOpen === next.isSettingsOpen &&
    prev.hasSpokenStarted === next.hasSpokenStarted &&
    prev.isPlaying === next.isPlaying &&
    prev.settings === next.settings &&
    prev.lines === next.lines &&
    prev.tokens === next.tokens &&
    prev.chapters === next.chapters &&
    prev.onUpdateProgress === next.onUpdateProgress &&
    prev.onSelectTokenIndex === next.onSelectTokenIndex &&
    prev.onSyncGuideTokenIndex === next.onSyncGuideTokenIndex &&
    prev.onHoverTokenIndex === next.onHoverTokenIndex &&
    prev.onUpdateSettings === next.onUpdateSettings &&
    prev.onRewindLine === next.onRewindLine &&
    prev.onAdvanceLine === next.onAdvanceLine
  );
});
