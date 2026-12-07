import React, { useRef, useState, useMemo, useEffect } from 'react';
import { Script, PrompterSettings, CloudSyncConfig, PrompterBackupPayload } from '../types';
import {
  FONT_COLOR_PRESETS,
  FONT_COLOR_MAP,
  DEFAULT_MIN_SPEAKER_COUNT,
  tokenizeScript,
  unifySpeakerColorsInScript,
  renameSpeakerInScript,
  normalizeSpeakerKey,
  SpeakerDetectionOptions,
} from '../utils/speechRecognition';
import { parseBackupJson } from '../utils/cloudSync';
import { extractTextFromDocumentFile } from '../utils/documentParser';
import { CloudModalTab } from './CloudSyncModal';
import {
  Play,
  Plus,
  Trash2,
  Download,
  Upload,
  Clock,
  FileText,
  Mic,
  Sliders,
  Sparkles,
  Palette,
  Eraser,
  Eye,
  Bookmark,
  Cloud,
  Search,
  Link2,
  RefreshCw,
  Users,
  UserPlus,
  Pencil,
  X,
  Check,
  RotateCcw,
} from 'lucide-react';

interface EditorViewProps {
  scripts: Script[];
  currentScriptId: string;
  onSelectScript: (id: string) => void;
  onUpdateScript: (id: string, updates: Partial<Script>) => void;
  onCreateScript: () => void;
  onDeleteScript: (id: string) => void;
  onImportScripts: (scripts: Script[]) => void;
  onImportBackupPayload: (payload: PrompterBackupPayload) => void;
  onNotifySuccess?: (message: string) => void;
  onNotifyError: (message: string) => void;
  onStartPrompter: () => void;
  settings: PrompterSettings;
  onOpenSettings: () => void;
  cloudConfig: CloudSyncConfig;
  isAutoSyncing?: boolean;
  onOpenCloudSync: (tab?: CloudModalTab) => void;
}

export const EditorView: React.FC<EditorViewProps> = ({
  scripts,
  currentScriptId,
  onSelectScript,
  onUpdateScript,
  onCreateScript,
  onDeleteScript,
  onImportScripts,
  onImportBackupPayload,
  onNotifySuccess,
  onNotifyError,
  onStartPrompter,
  settings,
  onOpenSettings,
  cloudConfig,
  isAutoSyncing = false,
  onOpenCloudSync,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // 기본적으로 컬러 미리보기를 항상 켜두어 색상이 적용된 모습을 즉시 볼 수 있게 함
  const [showColorPreview, setShowColorPreview] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  // 출연자(발표자) 추가 / 이름 변경 / 색상 선택 UI 상태
  const [isAddingSpeaker, setIsAddingSpeaker] = useState<boolean>(false);
  const [newSpeakerName, setNewSpeakerName] = useState<string>('');
  const [newSpeakerColorTag, setNewSpeakerColorTag] = useState<string>('노랑');
  const [editingSpeakerKey, setEditingSpeakerKey] = useState<string | null>(null);
  const [editingSpeakerName, setEditingSpeakerName] = useState<string>('');

  const activeScript = scripts.find((s) => s.id === currentScriptId) || scripts[0];

  useEffect(() => {
    setIsAddingSpeaker(false);
    setNewSpeakerName('');
    setEditingSpeakerKey(null);
    setEditingSpeakerName('');
  }, [activeScript?.id]);

  const activeMinSpeakerCount = activeScript?.minSpeakerCount ?? DEFAULT_MIN_SPEAKER_COUNT;

  const speakerOptions: SpeakerDetectionOptions = useMemo(
    () => ({
      customSpeakers: activeScript?.customSpeakers,
      excludedSpeakers: activeScript?.excludedSpeakers,
      speakerColors: activeScript?.speakerColors,
      minSpeakerCount: activeMinSpeakerCount,
    }),
    [
      activeScript?.customSpeakers,
      activeScript?.excludedSpeakers,
      activeScript?.speakerColors,
      activeMinSpeakerCount,
    ]
  );

  const filteredScripts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return scripts;
    return scripts.filter(
      (s) => s.title.toLowerCase().includes(q) || s.content.toLowerCase().includes(q)
    );
  }, [scripts, searchQuery]);

  const formatShortDate = (ts?: number) => {
    if (!ts) return '';
    try {
      return new Intl.DateTimeFormat('ko-KR', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts));
    } catch {
      return '';
    }
  };

  // 실시간 컬러 미리보기용 파싱 (줄 전체 색상 + 부분 드래그 인라인 색상 + 화자 배지 모두 완벽 반영)
  const parsedPreview = useMemo(() => {
    return tokenizeScript(activeScript?.content || '', speakerOptions);
  }, [activeScript?.content, speakerOptions]);

  // Calculate estimated speaking time (approx. 320 Korean characters per minute, excluding color tags)
  const spokenTextForCount = (activeScript?.content || '')
    .replace(/\{([^/}]+)\}/g, (match, tag) =>
      FONT_COLOR_MAP[tag.trim().toLowerCase()] ? '' : match
    )
    .replace(/\{\/[^}]*\}/g, '');
  const charCount = spokenTextForCount.replace(/\s+/g, ' ').trim().length;
  const wordCount = parsedPreview.tokens.length;
  const estimatedMinutes = wordCount === 0 ? 0 : Math.max(1, Math.ceil(charCount / 320));

  // Apply font color tag to selected text or current line(s)
  const handleApplyColor = (colorTag: string | null) => {
    const textarea = textareaRef.current;
    if (!textarea || !activeScript) return;

    const text = activeScript.content;
    const selStart = textarea.selectionStart;
    const selEnd = textarea.selectionEnd;

    // Find the start of the first line and end of the last line in the selection
    const lineStart = text.lastIndexOf('\n', selStart - 1) + 1;
    const nextNewline = text.indexOf('\n', selEnd);
    const lineEnd = nextNewline === -1 ? text.length : nextNewline;

    const selectedText = text.slice(selStart, selEnd);
    const isSingleLinePartialSelection =
      selStart !== selEnd &&
      !selectedText.includes('\n') &&
      (selStart > lineStart || selEnd < lineEnd) &&
      selectedText.trim().length < text.slice(lineStart, lineEnd).trim().length;

    let newContent = text;
    let newCursorPos = selEnd;

    if (colorTag === null) {
      // 색상 해제: 선택된 줄(또는 현재 줄)에서 색상 태그 {색상} 및 {/} 제거
      const targetBlock = text.slice(lineStart, lineEnd);
      const cleanedBlock = targetBlock
        .replace(/\{([^/}]+)\}\s*/g, (match, tag) =>
          FONT_COLOR_MAP[tag.trim().toLowerCase()] ? '' : match
        )
        .replace(/\{\/[^}]*\}/g, '');

      newContent = text.slice(0, lineStart) + cleanedBlock + text.slice(lineEnd);
      newCursorPos = lineStart + cleanedBlock.length;
    } else if (isSingleLinePartialSelection) {
      // 한 줄 안에서 특정 단어만 드래그한 경우: {색상}선택텍스트{/} 로 감싸기
      const cleanSelected = selectedText
        .replace(/\{([^/}]+)\}/g, '')
        .replace(/\{\/[^}]*\}/g, '');
      const wrapped = `{${colorTag}}${cleanSelected}{/}`;
      newContent = text.slice(0, selStart) + wrapped + text.slice(selEnd);
      newCursorPos = selStart + wrapped.length;
    } else {
      // 커서가 있는 줄 전체 또는 여러 줄을 드래그한 경우: 각 줄 앞에 {색상} 적용
      const targetBlock = text.slice(lineStart, lineEnd);
      const updatedBlock = targetBlock
        .split('\n')
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed || /^#{1,3}\s+/.test(trimmed)) return line;
          // 기존 줄의 색상 태그 제거 후 새 색상 태그 부여
          const withoutOldColor = line
            .replace(/^\s*\{([^/}]+)\}\s*/, (match, tag) =>
              FONT_COLOR_MAP[tag.trim().toLowerCase()] ? '' : match
            )
            .replace(/\{\/[^}]*\}/g, '');
          return `{${colorTag}} ${withoutOldColor.trimStart()}`;
        })
        .join('\n');

      newContent = text.slice(0, lineStart) + updatedBlock + text.slice(lineEnd);
      newCursorPos = lineStart + updatedBlock.length;
    }

    onUpdateScript(activeScript.id, { content: newContent });

    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(newCursorPos, newCursorPos);
    });
  };

  // 사용되지 않은 다음 추천 색상 태그 계산
  const pickNextUnusedColorTag = (): string => {
    const used = new Set(parsedPreview.speakers.map((s) => s.colorTag));
    const free = FONT_COLOR_PRESETS.find((p) => !used.has(p.tag));
    return free ? free.tag : FONT_COLOR_PRESETS[parsedPreview.speakers.length % FONT_COLOR_PRESETS.length].tag;
  };

  // 대본 전체에서 출연자 인원을 확인하고 같은 발표자의 색상을 중복 없이 하나로 자동 통일
  const handleUnifyAllSpeakerColors = () => {
    if (!activeScript) return;
    if (parsedPreview.speakers.length === 0) {
      onNotifyError(
        `대본에서 ${activeMinSpeakerCount}회 이상 등장하는 출연자(발표자)를 찾지 못했습니다. 기준 횟수를 낮추거나 아래 [출연자 추가] 버튼으로 직접 등록해 주세요.`
      );
      return;
    }

    // 중복 없는 고유 색상표 재계산
    const nextSpeakerColors: Record<string, string> = {};
    const usedTags = new Set<string>();
    parsedPreview.speakers.forEach((sp) => {
      if (!usedTags.has(sp.colorTag)) {
        nextSpeakerColors[sp.key] = sp.colorTag;
        usedTags.add(sp.colorTag);
      } else {
        const free = FONT_COLOR_PRESETS.find((p) => !usedTags.has(p.tag));
        const tag = free ? free.tag : sp.colorTag;
        nextSpeakerColors[sp.key] = tag;
        usedTags.add(tag);
      }
    });

    const unified = unifySpeakerColorsInScript(
      activeScript.content,
      nextSpeakerColors,
      speakerOptions
    );
    onUpdateScript(activeScript.id, {
      content: unified,
      speakerColors: nextSpeakerColors,
    });
    if (onNotifySuccess) {
      onNotifySuccess(
        `출연자 ${parsedPreview.speakers.length}명(${parsedPreview.speakers
          .map((s) => s.label)
          .join(', ')})을 인식하고 색상을 중복 없이 맞췄습니다!`
      );
    }
  };

  // 출연자 추가 패널 열기
  const handleOpenAddSpeaker = () => {
    setEditingSpeakerKey(null);
    setNewSpeakerName('');
    setNewSpeakerColorTag(pickNextUnusedColorTag());
    setIsAddingSpeaker(true);
  };

  // 새 출연자(발표자) 수동 추가
  const handleConfirmAddSpeaker = () => {
    if (!activeScript) return;
    const cleanName = newSpeakerName.trim().replace(/\s+/g, ' ');
    const key = normalizeSpeakerKey(cleanName);
    if (!cleanName || !key) {
      onNotifyError('추가할 출연자 이름을 입력해 주세요.');
      return;
    }

    const prevCustom = activeScript.customSpeakers || [];
    const nextCustom = prevCustom.some((n) => normalizeSpeakerKey(n) === key)
      ? prevCustom
      : [...prevCustom, cleanName];
    const nextExcluded = (activeScript.excludedSpeakers || []).filter(
      (k) => normalizeSpeakerKey(k) !== key
    );
    const nextColors = {
      ...(activeScript.speakerColors || {}),
      [key]: newSpeakerColorTag,
    };

    const nextOptions: SpeakerDetectionOptions = {
      customSpeakers: nextCustom,
      excludedSpeakers: nextExcluded,
      speakerColors: nextColors,
      minSpeakerCount: activeMinSpeakerCount,
    };
    const unified = unifySpeakerColorsInScript(activeScript.content, nextColors, nextOptions);

    onUpdateScript(activeScript.id, {
      content: unified,
      customSpeakers: nextCustom,
      excludedSpeakers: nextExcluded,
      speakerColors: nextColors,
    });

    setIsAddingSpeaker(false);
    setNewSpeakerName('');
    if (onNotifySuccess) {
      onNotifySuccess(`'${cleanName}' 출연자를 추가하고 '${newSpeakerColorTag}' 색상으로 설정했습니다.`);
    }
  };

  // 출연자 칩 클릭 시 인라인 편집 패널 열기/닫기
  const handleSelectSpeakerForEdit = (speakerKey: string, speakerLabel: string) => {
    setIsAddingSpeaker(false);
    if (editingSpeakerKey === speakerKey) {
      setEditingSpeakerKey(null);
      setEditingSpeakerName('');
    } else {
      setEditingSpeakerKey(speakerKey);
      setEditingSpeakerName(speakerLabel);
    }
  };

  // 선택한 출연자의 색상을 원하는 색상으로 즉시 변경
  const handleSetSpeakerColor = (speakerKey: string, speakerLabel: string, colorTag: string) => {
    if (!activeScript) return;
    const nextColors = {
      ...(activeScript.speakerColors || {}),
      [speakerKey]: colorTag,
    };
    const nextOptions: SpeakerDetectionOptions = {
      ...speakerOptions,
      speakerColors: nextColors,
    };
    const unified = unifySpeakerColorsInScript(activeScript.content, nextColors, nextOptions);
    onUpdateScript(activeScript.id, {
      content: unified,
      speakerColors: nextColors,
    });
    if (onNotifySuccess) {
      onNotifySuccess(`'${speakerLabel}' 출연자의 모든 대사를 '${colorTag}' 색상으로 변경했습니다.`);
    }
  };

  // 선택한 출연자의 이름을 대본 전체와 함께 일괄 변경
  const handleRenameSpeaker = (oldKey: string, oldLabel: string) => {
    if (!activeScript) return;
    const cleanNew = editingSpeakerName.trim().replace(/\s+/g, ' ');
    const newKey = normalizeSpeakerKey(cleanNew);
    if (!cleanNew || !newKey) {
      onNotifyError('변경할 출연자 이름을 입력해 주세요.');
      return;
    }
    if (cleanNew === oldLabel) {
      setEditingSpeakerKey(null);
      return;
    }

    const currentSpeaker = parsedPreview.speakers.find((s) => s.key === oldKey);
    const preservedColorTag =
      activeScript.speakerColors?.[oldKey] || currentSpeaker?.colorTag || pickNextUnusedColorTag();

    const renamedContent = renameSpeakerInScript(activeScript.content, oldKey, cleanNew, speakerOptions);

    const prevCustom = (activeScript.customSpeakers || []).filter(
      (n) => normalizeSpeakerKey(n) !== oldKey && normalizeSpeakerKey(n) !== newKey
    );
    const nextCustom = [...prevCustom, cleanNew];
    const nextExcluded = (activeScript.excludedSpeakers || []).filter(
      (k) => normalizeSpeakerKey(k) !== newKey
    );
    const nextColors: Record<string, string> = { ...(activeScript.speakerColors || {}) };
    delete nextColors[oldKey];
    nextColors[newKey] = preservedColorTag;

    const nextOptions: SpeakerDetectionOptions = {
      customSpeakers: nextCustom,
      excludedSpeakers: nextExcluded,
      speakerColors: nextColors,
      minSpeakerCount: activeMinSpeakerCount,
    };
    const unified = unifySpeakerColorsInScript(renamedContent, nextColors, nextOptions);

    onUpdateScript(activeScript.id, {
      content: unified,
      customSpeakers: nextCustom,
      excludedSpeakers: nextExcluded,
      speakerColors: nextColors,
    });

    setEditingSpeakerKey(newKey);
    setEditingSpeakerName(cleanNew);
    if (onNotifySuccess) {
      onNotifySuccess(`출연자 이름을 '${oldLabel}' → '${cleanNew}'(으)로 변경했습니다.`);
    }
  };

  // 오감지되거나 불필요한 출연자 제외/삭제
  const handleRemoveSpeaker = (speakerKey: string, speakerLabel: string) => {
    if (!activeScript) return;
    const prevCustom = activeScript.customSpeakers || [];
    const target = parsedPreview.speakers.find((s) => s.key === speakerKey);
    const isCustomSpeaker = prevCustom.some((n) => normalizeSpeakerKey(n) === speakerKey);
    const isUnusedCustomOnly = isCustomSpeaker && (target?.lineCount || 0) === 0;

    // 대본에 매칭된 줄이 있는 커스텀 출연자는 customSpeakers를 유지한 채 excludedSpeakers에만 넣어
    // 사용자가 [제외 복원]을 누르면 즉시 원래대로 복원되도록 보장
    const nextCustom = isUnusedCustomOnly
      ? prevCustom.filter((n) => normalizeSpeakerKey(n) !== speakerKey)
      : prevCustom;
    const prevExcluded = activeScript.excludedSpeakers || [];
    const nextExcluded =
      isUnusedCustomOnly || prevExcluded.includes(speakerKey)
        ? prevExcluded
        : [...prevExcluded, speakerKey];
    const nextColors = { ...(activeScript.speakerColors || {}) };
    if (isUnusedCustomOnly) {
      delete nextColors[speakerKey];
    }

    onUpdateScript(activeScript.id, {
      customSpeakers: nextCustom,
      excludedSpeakers: nextExcluded,
      speakerColors: nextColors,
    });
    setEditingSpeakerKey(null);
    setEditingSpeakerName('');
    if (onNotifySuccess) {
      onNotifySuccess(`'${speakerLabel}' 항목을 출연자 목록에서 제외했습니다.`);
    }
  };

  // 제외한 출연자 목록 초기화
  const handleResetExcludedSpeakers = () => {
    if (!activeScript) return;
    onUpdateScript(activeScript.id, { excludedSpeakers: [] });
    if (onNotifySuccess) {
      onNotifySuccess('제외했던 출연자 항목을 다시 복원했습니다.');
    }
  };

  // Process single or multiple uploaded/dropped files (.hwp, .hwpx, .docx, .txt, .md, or .json backup)
  const processIncomingFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const textScripts: Script[] = [];
    const now = Date.now();

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const lowerName = file.name.toLowerCase();
      try {
        if (lowerName.endsWith('.doc')) {
          throw new Error('구버전 .doc 파일은 워드에서 .docx 형식으로 저장한 뒤 불러와 주세요.');
        }

        if (lowerName.endsWith('.json')) {
          const text = await file.text();
          const payload = parseBackupJson(text);
          onImportBackupPayload(payload);
        } else {
          const extractedText = await extractTextFromDocumentFile(file);
          const title = file.name.replace(/\.[^/.]+$/, '') || `대본 ${i + 1}`;
          textScripts.push({
            id: `script-${now}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            title,
            content: extractedText,
            updatedAt: now + i,
          });
        }
      } catch (err: any) {
        onNotifyError(`'${file.name}' 불러오기 실패: ${err?.message || '파일을 읽을 수 없습니다.'}`);
      }
    }

    if (textScripts.length > 0) {
      onImportScripts(textScripts);
    }
  };

  // File import (multiple .txt/.md/.json)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await processIncomingFiles(e.target.files);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDraggingFile(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await processIncomingFiles(e.dataTransfer.files);
    }
  };

  // File export (.txt)
  const handleFileDownload = () => {
    if (!activeScript) return;
    const element = document.createElement('a');
    const file = new Blob([activeScript.content], { type: 'text/plain;charset=utf-8' });
    const objectUrl = URL.createObjectURL(file);
    element.href = objectUrl;
    element.download = `${activeScript.title || '대본'}.txt`;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  };

  return (
    <div
      className="flex h-screen bg-[#0d0e12] text-gray-200 overflow-hidden font-sans relative"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag & Drop Overlay */}
      {isDraggingFile && (
        <div className="absolute inset-0 z-50 bg-blue-950/80 backdrop-blur-sm border-4 border-dashed border-blue-400 flex flex-col items-center justify-center pointer-events-none">
          <Upload className="w-12 h-12 text-blue-300 mb-3" />
          <p className="text-xl font-bold text-white">대본 파일을 여기에 놓으세요</p>
          <p className="text-sm text-blue-200 mt-1">
            한글(.hwp/.hwpx), 워드(.docx), 텍스트(.txt/.md) 대본 파일 또는 백업(.json)을 한꺼번에 저장할 수 있습니다
          </p>
        </div>
      )}

      {/* Sidebar: Scripts list */}
      <aside className="w-64 lg:w-72 bg-[#13141a] border-r border-gray-800 flex flex-col flex-shrink-0">
        {/* Brand Header */}
        <div className="p-4 lg:p-5 border-b border-gray-800/80 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 lg:w-10 lg:h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-blue-500/20">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-bold text-white tracking-tight text-sm lg:text-base">스마트 프롬프터</h1>
              <p className="text-[11px] text-gray-400">Smart Voice Prompter</p>
            </div>
          </div>
        </div>

        {/* Script List Header */}
        <div className="px-4 py-2.5 flex items-center justify-between border-b border-gray-800/50">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">
            대본 보관함 ({scripts.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 font-medium px-2 py-1 rounded-md hover:bg-emerald-950/40 transition-colors"
              title="한글(.hwp/.hwpx), 워드(.docx), 텍스트(.txt/.md) 대본 파일 여러 개를 한꺼번에 보관함에 추가"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>파일 추가</span>
            </button>
            <button
              onClick={onCreateScript}
              className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 font-medium px-2 py-1 rounded-md hover:bg-blue-950/40 transition-colors"
              title="빈 대본 새로 만들기"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>새 대본</span>
            </button>
          </div>
        </div>

        {/* Search box */}
        <div className="px-3 pt-2.5 pb-1">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="저장된 대본 검색..."
              className="w-full pl-8 pr-3 py-1.5 bg-[#0e0f14] border border-gray-800 rounded-lg text-xs text-gray-200 placeholder-gray-500 focus:outline-none focus:border-blue-500/60 select-text"
            />
          </div>
        </div>

        {/* Script List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {filteredScripts.length === 0 ? (
            <div className="text-center py-6 text-xs text-gray-500">
              검색 결과가 없습니다
            </div>
          ) : (
            filteredScripts.map((script) => (
              <div
                key={script.id}
                onClick={() => onSelectScript(script.id)}
                className={`group flex items-center justify-between p-2.5 rounded-xl cursor-pointer transition-all ${
                  script.id === currentScriptId
                    ? 'bg-blue-600/20 border border-blue-500/50 text-white shadow-sm'
                    : 'hover:bg-gray-800/60 text-gray-400 hover:text-gray-200 border border-transparent'
                }`}
              >
                <div className="flex items-start gap-2.5 overflow-hidden">
                  <FileText
                    className={`w-4 h-4 flex-shrink-0 mt-0.5 ${
                      script.id === currentScriptId ? 'text-blue-400' : 'text-gray-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{script.title || '제목 없음'}</div>
                    <div className="text-[10px] text-gray-500 mt-0.5">
                      {formatShortDate(script.updatedAt)}
                    </div>
                  </div>
                </div>

                {scripts.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`'${script.title || '제목 없음'}' 대본을 삭제하시겠습니까?`)) {
                        onDeleteScript(script.id);
                      }
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 text-gray-500 hover:text-red-400 rounded transition-opacity flex-shrink-0"
                    title="삭제"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {/* Bottom Cloud Sync & Cross-PC Card */}
        <div className="p-3.5 border-t border-gray-800/80 bg-[#101116] space-y-2.5">
          <button
            type="button"
            onClick={() => onOpenCloudSync('cloud')}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition-all ${
              cloudConfig.token
                ? 'bg-emerald-950/30 hover:bg-emerald-950/50 border-emerald-600/50 text-emerald-200'
                : 'bg-blue-950/30 hover:bg-blue-950/50 border-blue-600/40 text-blue-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {isAutoSyncing ? (
                <RefreshCw className="w-4 h-4 text-emerald-400 animate-spin flex-shrink-0" />
              ) : (
                <Cloud
                  className={`w-4 h-4 flex-shrink-0 ${
                    cloudConfig.token ? 'text-emerald-400' : 'text-blue-400'
                  }`}
                />
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">
                  {cloudConfig.token
                    ? isAutoSyncing
                      ? '클라우드 자동 저장 중...'
                      : '클라우드 동기화 연결됨'
                    : '다른 PC 클라우드 동기화'}
                </div>
                <div className="text-[10px] text-gray-400 truncate">
                  {cloudConfig.token
                    ? `${cloudConfig.username || 'GitHub'} · 백업/불러오기`
                    : 'GitHub 저장 · 백업 · 링크공유'}
                </div>
              </div>
            </div>
            <span
              className={`w-2 h-2 rounded-full flex-shrink-0 ${
                cloudConfig.token ? 'bg-emerald-400' : 'bg-blue-400/60'
              }`}
            />
          </button>

          <p className="text-[10px] text-gray-500 leading-relaxed px-0.5">
            한글(.hwp/.hwpx), 워드(.docx), .txt, .json 파일을 화면에 드래그해도 보관함에 자동 저장됩니다.
          </p>
        </div>
      </aside>

      {/* Main Content: Script Editor */}
      <main className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Editor Top Bar */}
        <header className="h-16 border-b border-gray-800 px-4 lg:px-6 flex items-center justify-between gap-3 bg-[#111218] flex-shrink-0">
          <div className="flex-1 min-w-[140px] max-w-lg">
            <input
              type="text"
              value={activeScript?.title || ''}
              onChange={(e) => onUpdateScript(activeScript.id, { title: e.target.value })}
              placeholder="대본 제목 입력..."
              className="w-full bg-transparent text-base lg:text-lg font-bold text-white focus:outline-none placeholder-gray-500 select-text truncate"
            />
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {/* Import / Export */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".txt,.md,.docx,.hwp,.hwpx,.json"
              multiple
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 text-xs font-medium text-gray-300 bg-gray-800/80 hover:bg-gray-700 hover:text-white rounded-lg border border-gray-700 transition-colors whitespace-nowrap"
              title="한글(.hwp, .hwpx), 워드(.docx), 텍스트(.txt, .md) 대본 파일 불러오기 또는 백업(.json) 복원"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">파일 불러오기 (HWP·DOCX)</span>
            </button>

            <button
              onClick={handleFileDownload}
              className="flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 text-xs font-medium text-gray-300 bg-gray-800/80 hover:bg-gray-700 hover:text-white rounded-lg border border-gray-700 transition-colors whitespace-nowrap"
              title="현재 대본을 텍스트 파일(.txt)로 저장"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">파일 저장</span>
            </button>

            {/* Cloud Sync / Backup Button */}
            <button
              onClick={() => onOpenCloudSync('cloud')}
              className={`flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                cloudConfig.token
                  ? 'bg-emerald-900/40 hover:bg-emerald-800/50 border-emerald-500/60 text-emerald-200'
                  : 'bg-blue-900/30 hover:bg-blue-800/40 border-blue-500/50 text-blue-200'
              }`}
              title="다른 PC에서도 대본 불러오기 (GitHub 클라우드 동기화 · 전체 백업)"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span className="hidden md:inline">클라우드 · 백업</span>
            </button>

            {/* Quick Share Link Button */}
            <button
              onClick={() => onOpenCloudSync('share')}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-gray-300 bg-gray-800/80 hover:bg-gray-700 hover:text-white rounded-lg border border-gray-700 transition-colors whitespace-nowrap"
              title="현재 대본을 다른 PC로 보내는 공유 링크(URL) 복사"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">공유 링크</span>
            </button>

            {/* Settings Quick Status */}
            <div className="hidden 2xl:flex items-center gap-2 px-3 py-1.5 bg-gray-800/60 rounded-lg border border-gray-700/60 text-xs text-gray-400 whitespace-nowrap">
              <span className="flex items-center gap-1">
                <Mic className={`w-3.5 h-3.5 ${settings.voiceTracking ? 'text-blue-400' : 'text-gray-500'}`} />
                <span>{settings.voiceTracking ? '음성추적 ON' : '일반스크롤'}</span>
              </span>
              <span>•</span>
              <span>{settings.fontSize}px</span>
            </div>

            {/* Settings */}
            <button
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 text-xs font-medium text-gray-300 bg-gray-800/80 hover:bg-gray-700 hover:text-white rounded-lg border border-gray-700 transition-colors whitespace-nowrap"
              title="환경설정"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">환경설정</span>
            </button>

            {/* Start Prompter Button */}
            <button
              onClick={onStartPrompter}
              className="flex items-center gap-2 px-4 lg:px-5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-xl font-bold text-sm shadow-lg shadow-blue-600/30 transition-all transform active:scale-95 whitespace-nowrap"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>프롬프터 시작</span>
            </button>
          </div>
        </header>

        {/* Script Content Editor */}
        <div className="flex-1 flex flex-col p-6 overflow-hidden">
          {/* 토크형 촬영 출연자별 폰트 색상 지정 툴바 */}
          <div className="mb-3 p-3 bg-[#14151c] border border-gray-800 rounded-xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-300 mr-2">
                  <Palette className="w-4 h-4 text-amber-400" />
                  <span>폰트 색상 (줄에 커서 또는 단어 드래그 후 클릭):</span>
                </div>

                {FONT_COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.tag}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()} // 드래그 선택 영역이 풀리지 않도록 보호
                    onClick={() => handleApplyColor(preset.tag)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-900/90 hover:bg-gray-800 border ${preset.borderClass} text-xs font-medium ${preset.textClass} transition-all active:scale-95 shadow-sm`}
                    title={`선택한 줄 또는 단어에 '${preset.label}' 색상을 적용합니다`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleApplyColor(null)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-800/80 hover:bg-gray-700 border border-gray-700 text-xs text-gray-300 hover:text-white transition-all"
                  title="선택한 줄의 색상을 기본색(흰색)으로 되돌립니다"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>기본색(해제)</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUnifyAllSpeakerColors}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/50 text-amber-200 text-xs font-semibold transition-all whitespace-nowrap"
                  title="대본 전체의 출연자 인원을 확인하고 같은 출연자의 모든 대사 색상을 중복 없이 맞춥니다"
                >
                  <Users className="w-3.5 h-3.5 text-amber-400" />
                  <span>출연자 색상 맞추기</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowColorPreview((prev) => !prev)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold transition-all whitespace-nowrap ${
                    showColorPreview
                      ? 'bg-blue-600/30 border-blue-500 text-blue-300'
                      : 'bg-gray-800/70 border-gray-700 text-gray-400 hover:text-white'
                  }`}
                  title="우측 컬러 미리보기 창을 켜거나 끕니다"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{showColorPreview ? '미리보기 켜짐' : '미리보기 열기'}</span>
                </button>
              </div>
            </div>

            {/* 감지된 출연자(발표자) 관리 바: 자동 인원 인식 + 직접 추가 + 이름/색상 변경 + 제외 */}
            <div className="pt-2 border-t border-gray-800/80 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-gray-400 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-blue-400" />
                  <span>
                    {parsedPreview.speakers.length > 0
                      ? `감지된 출연자 (${parsedPreview.speakers.length}명 · 클릭해 이름/색상 변경):`
                      : `감지된 출연자 없음 (${activeMinSpeakerCount}회 미만 제외):`}
                  </span>
                </span>

                <select
                  aria-label="자동 발표자 인식 최소 등장 횟수"
                  value={activeMinSpeakerCount}
                  onChange={(e) => {
                    if (!activeScript) return;
                    const val = parseInt(e.target.value, 10);
                    if (Number.isFinite(val) && val >= 1) {
                      onUpdateScript(activeScript.id, { minSpeakerCount: val });
                    }
                  }}
                  title="대본에서 이 횟수 미만으로 등장하는 머릿말·항목은 자동 발표자에서 제외합니다 (기본 10회)"
                  className="px-2 py-0.5 rounded-full bg-gray-900 border border-gray-700 text-[11px] text-gray-300 focus:outline-none focus:border-blue-500 cursor-pointer"
                >
                  <option value={10}>10회 이상 (기본)</option>
                  <option value={5}>5회 이상</option>
                  <option value={3}>3회 이상</option>
                  <option value={2}>2회 이상</option>
                  <option value={1}>1회 이상</option>
                </select>

                {parsedPreview.speakers.map((sp) => {
                  const isSelected = editingSpeakerKey === sp.key;
                  return (
                    <button
                      key={sp.key}
                      type="button"
                      onClick={() => handleSelectSpeakerForEdit(sp.key, sp.label)}
                      className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold transition-all hover:brightness-125 active:scale-95 ${
                        isSelected ? 'ring-2 ring-white/80 brightness-125' : ''
                      }`}
                      style={{
                        color: sp.colorHex,
                        borderColor: isSelected ? sp.colorHex : `${sp.colorHex}66`,
                        backgroundColor: isSelected ? `${sp.colorHex}30` : `${sp.colorHex}18`,
                      }}
                      title={`클릭하여 '${sp.label}' 출연자의 이름·색상을 변경하거나 제외합니다`}
                    >
                      <span
                        className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ backgroundColor: sp.colorHex }}
                      />
                      <span>{sp.label}</span>
                      <span className="text-[10px] opacity-75">({sp.lineCount})</span>
                      <Pencil className="w-2.5 h-2.5 opacity-60" />
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={handleOpenAddSpeaker}
                  className="flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-dashed border-blue-500/60 bg-blue-950/30 hover:bg-blue-900/40 text-blue-300 text-xs font-semibold transition-all"
                  title="자동으로 인식되지 않은 출연자 이름을 직접 추가합니다"
                >
                  <UserPlus className="w-3 h-3" />
                  <span>출연자 추가</span>
                </button>

                {(activeScript?.excludedSpeakers?.length || 0) > 0 && (
                  <button
                    type="button"
                    onClick={handleResetExcludedSpeakers}
                    className="flex items-center gap-1 px-2 py-0.5 rounded-full border border-gray-700 bg-gray-800/70 hover:bg-gray-700 text-[11px] text-gray-300 transition-colors"
                    title="제외했던 출연자 항목을 다시 자동 인식에 포함합니다"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>제외 복원 ({activeScript?.excludedSpeakers?.length})</span>
                  </button>
                )}
              </div>

              {/* 새 출연자 추가 인라인 폼 */}
              {isAddingSpeaker && (
                <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#0e1017] border border-blue-500/40">
                  <span className="text-xs font-semibold text-blue-300 flex items-center gap-1">
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>새 출연자:</span>
                  </span>
                  <input
                    type="text"
                    value={newSpeakerName}
                    onChange={(e) => setNewSpeakerName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmAddSpeaker();
                      if (e.key === 'Escape') setIsAddingSpeaker(false);
                    }}
                    placeholder="출연자 이름 입력 (예: 김철수, 진행자)"
                    autoFocus
                    className="px-2.5 py-1 bg-[#161822] border border-gray-700 rounded-lg text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 select-text w-52"
                  />
                  <div className="flex items-center gap-1">
                    {FONT_COLOR_PRESETS.map((preset) => (
                      <button
                        key={`add-col-${preset.tag}`}
                        type="button"
                        onClick={() => setNewSpeakerColorTag(preset.tag)}
                        className={`w-5 h-5 rounded-full transition-transform flex items-center justify-center ${
                          newSpeakerColorTag === preset.tag
                            ? 'ring-2 ring-white scale-110'
                            : 'opacity-70 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                        title={preset.label}
                      >
                        {newSpeakerColorTag === preset.tag && (
                          <Check className="w-3 h-3 text-black stroke-[3]" />
                        )}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={handleConfirmAddSpeaker}
                    className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
                  >
                    추가
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAddingSpeaker(false)}
                    className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
                    title="취소"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* 선택된 출연자 이름 변경 / 색상 직접 지정 / 제외 인라인 패널 */}
              {editingSpeakerKey &&
                (() => {
                  const targetSpeaker = parsedPreview.speakers.find((s) => s.key === editingSpeakerKey);
                  if (!targetSpeaker) return null;
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#0e1017] border border-gray-700/80">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-gray-300 flex items-center gap-1">
                          <Pencil className="w-3 h-3 text-amber-400" />
                          <span>이름 변경:</span>
                        </span>
                        <input
                          type="text"
                          value={editingSpeakerName}
                          onChange={(e) => setEditingSpeakerName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleRenameSpeaker(targetSpeaker.key, targetSpeaker.label);
                            }
                            if (e.key === 'Escape') {
                              setEditingSpeakerKey(null);
                            }
                          }}
                          className="px-2.5 py-1 bg-[#161822] border border-gray-700 rounded-lg text-xs text-white focus:outline-none focus:border-amber-400 select-text w-40"
                        />
                        <button
                          type="button"
                          onClick={() => handleRenameSpeaker(targetSpeaker.key, targetSpeaker.label)}
                          className="px-2.5 py-1 rounded-lg bg-amber-600/30 hover:bg-amber-600/50 border border-amber-500/50 text-amber-200 text-xs font-semibold transition-colors"
                        >
                          이름 적용
                        </button>

                        <span className="text-gray-700 mx-0.5">|</span>

                        <span className="text-xs text-gray-400">색상:</span>
                        <div className="flex items-center gap-1">
                          {FONT_COLOR_PRESETS.map((preset) => {
                            const isCurrent = targetSpeaker.colorTag === preset.tag;
                            return (
                              <button
                                key={`edit-col-${preset.tag}`}
                                type="button"
                                onClick={() =>
                                  handleSetSpeakerColor(
                                    targetSpeaker.key,
                                    targetSpeaker.label,
                                    preset.tag
                                  )
                                }
                                className={`w-5 h-5 rounded-full transition-transform flex items-center justify-center ${
                                  isCurrent
                                    ? 'ring-2 ring-white scale-110'
                                    : 'opacity-70 hover:opacity-100'
                                }`}
                                style={{ backgroundColor: preset.hex }}
                                title={`${preset.label} 색상으로 변경`}
                              >
                                {isCurrent && <Check className="w-3 h-3 text-black stroke-[3]" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleRemoveSpeaker(targetSpeaker.key, targetSpeaker.label)
                          }
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-950/50 hover:bg-red-900/60 border border-red-500/40 text-red-300 text-xs font-medium transition-colors"
                          title="이 항목을 출연자 목록에서 제외합니다"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>출연자 제외</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingSpeakerKey(null)}
                          className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
                          title="닫기"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })()}
            </div>
          </div>

          {/* 에디터 영역 + 실시간 프롬프터 컬러 미리보기 (단어별/줄별 모든 색상 100% 반영) */}
          <div className="flex-1 flex gap-4 overflow-hidden">
            <div className="flex-1 flex flex-col h-full overflow-hidden">
              <div className="text-xs font-semibold text-gray-400 mb-1.5 px-1 flex items-center justify-between">
                <span>✏️ 대본 입력 및 편집</span>
                <span className="text-[11px] text-gray-500">원하는 줄이나 단어를 드래그하고 위 색상 버튼을 눌러보세요</span>
              </div>
              <textarea
                ref={textareaRef}
                value={activeScript?.content || ''}
                onChange={(e) => onUpdateScript(activeScript.id, { content: e.target.value })}
                placeholder="# 1. 토크형 오프닝&#10;{노랑} [진행자] 안녕하세요, 반갑습니다! 오늘 스마트 프롬프터 토크쇼에 오신 여러분을 환영합니다.&#10;{하늘} [출연자A] 네, 안녕하세요! 초대해 주셔서 정말 감사합니다.&#10;{초록} [출연자B] 반갑습니다 여러분! 오늘 알찬 이야기를 들려드리겠습니다."
                className="flex-1 w-full p-5 bg-[#14141a] border border-gray-800 rounded-2xl text-gray-100 placeholder-gray-600 text-base leading-relaxed focus:outline-none focus:border-blue-500/80 focus:ring-2 focus:ring-blue-500/20 resize-none font-sans select-text"
              />
            </div>

            {showColorPreview && (
              <div className="flex-1 flex flex-col h-full overflow-hidden">
                <div className="text-xs font-semibold text-amber-300 mb-1.5 px-1 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5" />
                    <span>실시간 프롬프터 컬러 미리보기</span>
                  </span>
                  <span className="text-[11px] font-normal text-gray-400">실제 프롬프터와 동일하게 색상이 적용되어 표시됩니다</span>
                </div>
                <div className="flex-1 p-5 bg-black border border-gray-800 rounded-2xl overflow-y-auto space-y-2.5">
                  {parsedPreview.lines.map((line) => {
                    // 1) 챕터 구분 헤더
                    if (line.isChapterHeading && line.chapterTitle) {
                      return (
                        <div
                          key={`prev-chap-${line.lineIndex}`}
                          className="flex items-center gap-1.5 text-blue-400 font-bold text-sm border-b border-blue-500/30 pb-1 pt-3"
                        >
                          <Bookmark className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" />
                          <span>{line.chapterTitle}</span>
                        </div>
                      );
                    }

                    // 2) 빈 줄
                    if (line.tokens.length === 0) {
                      return <div key={`prev-empty-${line.lineIndex}`} className="h-2.5" />;
                    }

                    // 3) 문장 및 단어별 실제 컬러 렌더링 (실제 발표자 대사만 컬러 부여, 인트로/바디/인써트 등 삽입글은 무색 중립 표시)
                    return (
                      <div
                        key={`prev-line-${line.lineIndex}`}
                        className={
                          line.isNonSpokenInsert
                            ? 'text-base font-normal leading-relaxed text-gray-300/90'
                            : 'text-lg font-semibold leading-relaxed'
                        }
                      >
                        {line.speakerLabel && (
                          <span
                            className="inline-block mr-2 px-2 py-0.5 rounded-md border font-bold text-xs align-middle"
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
                            key={`prev-tok-${tok.index}`}
                            className={`inline-block mr-1.5 ${
                              tok.isParenthetical
                                ? 'opacity-60 italic text-gray-400 font-normal'
                                : line.isNonSpokenInsert
                                ? 'text-gray-300/90 font-normal'
                                : ''
                            }`}
                            style={
                              !tok.isParenthetical && !line.isNonSpokenInsert
                                ? { color: tok.color || '#ffffff' }
                                : undefined
                            }
                          >
                            {tok.word}
                          </span>
                        ))}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Editor Footer: Stats */}
          <div className="mt-4 flex items-center justify-between text-xs text-gray-400">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-gray-500" />
                <span>{charCount.toLocaleString()} 자</span>
                <span className="text-gray-600">|</span>
                <span>{wordCount.toLocaleString()} 단어</span>
              </span>
              <span className="flex items-center gap-1.5 text-blue-400">
                <Clock className="w-3.5 h-3.5" />
                <span>예상 발표 시간: 약 {estimatedMinutes}분</span>
              </span>
            </div>

            <div className="flex items-center gap-3 text-gray-500">
              <span className="text-amber-300/90 font-medium">🎨 실시간 컬러 미리보기 적용</span>
              <span>•</span>
              <span className="text-blue-400/90 font-medium">첫 발화 시 스크롤 시작 & 속도 동조</span>
              <span>•</span>
              <span className="text-emerald-400/90 font-medium">← (왼쪽 화살표): 한 문장 위로</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
