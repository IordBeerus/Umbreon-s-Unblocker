import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import type { User } from 'firebase/auth';
import { apiUrl } from '../utils/apiUrl';
import {
  CheckCircle2,
  FileCode2,
  Image as ImageIcon,
  Lock,
  LogIn,
  LogOut,
  Play,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { recordOwnerGameUpload } from '../firebase';
import type { GameCategory, GameItem } from '../types';

interface CoverCandidate {
  url: string;
  previewUrl: string;
  source: string;
}

interface UploadGameViewProps {
  authUser: User | null;
  authReady: boolean;
  isOwner: boolean;
  authError: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onGameUploaded: (game: GameItem) => void;
  onPlayGame: (game: GameItem) => void;
}

const CATEGORIES: GameCategory[] = ['Arcade', 'Puzzle', 'Strategy', 'Action', 'Custom'];
const MAX_UPLOAD_BYTES = 600 * 1024 * 1024; // 600 MB
const INLINE_EDITOR_LIMIT_BYTES = 2 * 1024 * 1024; // Avoid freezing React textarea for >2 MB files

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const STARTER_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Tap Target Mini</title>
  <style>
    body { margin:0; display:flex; flex-direction:column; align-items:center; justify-content:center; height:100vh; background:#0f172a; color:#f8fafc; font-family:sans-serif; }
    button { padding:16px 28px; font-size:18px; font-weight:700; border:none; border-radius:10px; background:#2563eb; color:#fff; cursor:pointer; }
  </style>
</head>
<body>
  <h1 id="score">Score: 0</h1>
  <button onclick="hit()">Click Me</button>
  <script>
    let s = 0;
    function hit() { s++; document.getElementById('score').textContent = 'Score: ' + s; }
  </script>
</body>
</html>`;

export function UploadGameView({
  authUser,
  authReady,
  isOwner,
  authError,
  onSignIn,
  onSignOut,
  onGameUploaded,
  onPlayGame,
}: UploadGameViewProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GameCategory>('Custom');
  const [description, setDescription] = useState('');
  const [controls, setControls] = useState('Keyboard / Mouse');
  const [html, setHtml] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdGame, setCreatedGame] = useState<GameItem | null>(null);

  const [coverCandidates, setCoverCandidates] = useState<CoverCandidate[]>([]);
  const [coverIndex, setCoverIndex] = useState(0);
  const [customCoverUrl, setCustomCoverUrl] = useState('');
  const [coverMode, setCoverMode] = useState<'auto' | 'none'>('auto');
  const [searchingCover, setSearchingCover] = useState(false);
  const lastSearchedTitleRef = useRef('');

  const searchCoverOnline = useCallback(
    async (queryTitle: string) => {
      const clean = queryTitle.trim();
      if (!authUser || !isOwner || clean.length < 2) {
        setCoverCandidates([]);
        return;
      }

      lastSearchedTitleRef.current = clean;
      setSearchingCover(true);
      try {
        const idToken = await authUser.getIdToken();
        const resp = await fetch(apiUrl(`/api/games/cover-search?q=${encodeURIComponent(clean)}`), {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as { candidates?: CoverCandidate[] };
        if (lastSearchedTitleRef.current === clean) {
          setCoverCandidates(Array.isArray(data.candidates) ? data.candidates : []);
          setCoverIndex(0);
        }
      } catch {
        // ignore transient cover preview error
      } finally {
        setSearchingCover(false);
      }
    },
    [authUser, isOwner]
  );

  useEffect(() => {
    if (!isOwner || !authUser || coverMode === 'none' || customCoverUrl.trim()) return;
    const clean = title.trim();
    if (clean.length < 2) {
      setCoverCandidates([]);
      return;
    }
    if (clean === lastSearchedTitleRef.current) return;

    const timer = window.setTimeout(() => {
      void searchCoverOnline(clean);
    }, 550);
    return () => window.clearTimeout(timer);
  }, [title, isOwner, authUser, coverMode, customCoverUrl, searchCoverOnline]);

  const activeCandidate =
    coverMode === 'none'
      ? null
      : coverCandidates.length > 0
      ? coverCandidates[coverIndex % coverCandidates.length]
      : null;

  const selectedCoverUrl =
    coverMode === 'none'
      ? ''
      : customCoverUrl.trim() || activeCandidate?.url || '';

  const previewCoverSrc =
    coverMode === 'none'
      ? ''
      : customCoverUrl.trim()
      ? apiUrl(`/api/proxy?url=${encodeURIComponent(customCoverUrl.trim())}`)
      : activeCandidate?.previewUrl || '';

  const loadHtmlFile = async (file: File) => {
    setError(null);
    setCreatedGame(null);

    if (file.size === 0) {
      setError('Selected HTML file is empty.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError(`Selected file (${formatFileSize(file.size)}) exceeds the 600 MB limit.`);
      return;
    }

    setSelectedFile(file);
    setFileName(`${file.name} (${formatFileSize(file.size)})`);

    // Only read the head of large files to infer <title>, avoiding browser memory spikes
    const headText = await file.slice(0, 65536).text();
    if (!title.trim()) {
      const titleMatch = headText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const inferred = titleMatch
        ? titleMatch[1].replace(/\s+/g, ' ').trim()
        : file.name.replace(/\.(html|htm)$/i, '');
      setTitle(inferred.slice(0, 80));
    }

    if (file.size <= INLINE_EDITOR_LIMIT_BYTES) {
      setHtml(await file.text());
    } else {
      setHtml('');
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await loadHtmlFile(file);
  };

  const handleDrop = async (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await loadHtmlFile(file);
  };

  const handleOwnerSignIn = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  const UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MB chunks stay well under Cloud Run's 32 MiB request cap

  const sendSingleChunk = (
    uploadId: string,
    offset: number,
    chunkBlob: Blob,
    totalBytes: number,
    idToken: string
  ): Promise<{ ok: boolean; error?: string; status: number }> =>
    new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiUrl(`/api/games/upload/${encodeURIComponent(uploadId)}/chunk`));
      xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-Chunk-Offset', String(offset));

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && totalBytes > 0) {
          const uploadedSoFar = offset + evt.loaded;
          setUploadProgress(Math.min(99, Math.round((uploadedSoFar / totalBytes) * 100)));
        }
      };

      xhr.onload = () => {
        try {
          const parsed = JSON.parse(xhr.responseText || '{}') as { error?: string };
          resolve({
            ok: xhr.status >= 200 && xhr.status < 300,
            status: xhr.status,
            error: parsed.error,
          });
        } catch {
          resolve({
            ok: false,
            status: xhr.status,
            error: `Upload failed at offset ${offset} (HTTP ${xhr.status}).`,
          });
        }
      };

      xhr.onerror = () => {
        resolve({ ok: false, status: 0, error: 'Network error while uploading chunk.' });
      };

      xhr.send(chunkBlob);
    });

  const uploadFileStream = async (
    file: File
  ): Promise<{ game?: GameItem; error?: string; ok: boolean }> => {
    if (!authUser) {
      return { ok: false, error: 'Only the verified site owner can upload games.' };
    }

    // Small files (<= 8 MB) upload in a single streaming request
    if (file.size <= UPLOAD_CHUNK_BYTES) {
      const idToken = await authUser.getIdToken();
      return new Promise((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', apiUrl('/api/games/upload'));
        xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.setRequestHeader('X-Game-Title', encodeURIComponent(title));
        xhr.setRequestHeader('X-Game-Category', encodeURIComponent(category));
        xhr.setRequestHeader('X-Game-Description', encodeURIComponent(description));
        xhr.setRequestHeader('X-Game-Controls', encodeURIComponent(controls));
        xhr.setRequestHeader('X-Game-Cover-Mode', encodeURIComponent(coverMode));
        if (selectedCoverUrl) {
          xhr.setRequestHeader('X-Game-Cover-Url', encodeURIComponent(selectedCoverUrl));
        }

        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            setUploadProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
          }
        };

        xhr.onload = () => {
          setUploadProgress(100);
          try {
            const parsed = JSON.parse(xhr.responseText || '{}') as { game?: GameItem; error?: string };
            resolve({
              ok: xhr.status >= 200 && xhr.status < 300,
              game: parsed.game,
              error: parsed.error,
            });
          } catch {
            resolve({
              ok: false,
              error:
                xhr.status === 413 && file.size > MAX_UPLOAD_BYTES
                  ? 'HTML file exceeds the 600 MB limit.'
                  : `Upload failed (HTTP ${xhr.status}).`,
            });
          }
        };

        xhr.onerror = () => {
          resolve({ ok: false, error: 'Network error while streaming HTML game.' });
        };

        xhr.send(file);
      });
    }

    // Files > 8 MB up to 600 MB upload via resumable 8 MB chunks
    let uploadId = '';
    try {
      const startToken = await authUser.getIdToken();
      const startRes = await fetch(apiUrl('/api/games/upload/start'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${startToken}`,
        },
        body: JSON.stringify({
          title,
          category,
          description,
          controls,
          coverUrl: selectedCoverUrl || undefined,
          coverMode,
          totalBytes: file.size,
        }),
      });
      const startData = (await startRes.json()) as { uploadId?: string; error?: string };
      if (!startRes.ok || !startData.uploadId) {
        return { ok: false, error: startData.error || 'Failed to initialize upload.' };
      }
      uploadId = startData.uploadId;

      for (let offset = 0; offset < file.size; offset += UPLOAD_CHUNK_BYTES) {
        const chunkBlob = file.slice(offset, Math.min(file.size, offset + UPLOAD_CHUNK_BYTES));
        let attempt = 0;
        let chunkOk = false;
        let lastErr = 'Failed to upload game chunk.';

        while (attempt < 3 && !chunkOk) {
          attempt += 1;
          const chunkToken = await authUser.getIdToken(attempt > 1);
          const res = await sendSingleChunk(uploadId, offset, chunkBlob, file.size, chunkToken);
          if (res.ok) {
            chunkOk = true;
          } else {
            lastErr = res.error || lastErr;
            if (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 408 && res.status !== 429) {
              break;
            }
          }
        }

        if (!chunkOk) {
          await fetch(apiUrl(`/api/games/upload/${encodeURIComponent(uploadId)}`), {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${await authUser.getIdToken()}` },
          }).catch(() => {});
          return { ok: false, error: lastErr };
        }
      }

      setUploadProgress(99);
      const finishToken = await authUser.getIdToken();
      const finishRes = await fetch(apiUrl(`/api/games/upload/${encodeURIComponent(uploadId)}/finish`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${finishToken}`,
        },
      });
      const finishData = (await finishRes.json()) as { game?: GameItem; error?: string };
      if (!finishRes.ok || !finishData.game) {
        return { ok: false, error: finishData.error || 'Failed to finalize uploaded game.' };
      }

      setUploadProgress(100);
      return { ok: true, game: finishData.game };
    } catch {
      if (uploadId) {
        const tok = await authUser.getIdToken().catch(() => '');
        if (tok) {
          await fetch(apiUrl(`/api/games/upload/${encodeURIComponent(uploadId)}`), {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${tok}` },
          }).catch(() => {});
        }
      }
      return { ok: false, error: 'Network error while uploading HTML game.' };
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!authUser || !isOwner) {
      setError('Only the verified site owner can upload games.');
      return;
    }

    if (!selectedFile && !html.trim()) {
      setError('Select an .html game file or paste HTML source code.');
      return;
    }

    setError(null);
    setCreatedGame(null);
    setSubmitting(true);
    setUploadProgress(selectedFile ? 0 : null);

    try {
      const idToken = await authUser.getIdToken();
      let uploadResult: { ok: boolean; game?: GameItem; error?: string };

      if (selectedFile) {
        uploadResult = await uploadFileStream(selectedFile);
      } else {
        const res = await fetch(apiUrl('/api/games'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            title,
            category,
            description,
            controls,
            html,
            coverUrl: selectedCoverUrl || undefined,
            coverMode,
          }),
        });
        const data = (await res.json()) as { game?: GameItem; error?: string };
        uploadResult = { ok: res.ok, game: data.game, error: data.error };
      }

      if (!uploadResult.ok || !uploadResult.game) {
        setError(uploadResult.error || 'Failed to upload game.');
        return;
      }

      try {
        await recordOwnerGameUpload(uploadResult.game, authUser.uid);
      } catch (firestoreErr) {
        console.warn('Metadata sync skipped:', firestoreErr);
      }

      onGameUploaded(uploadResult.game);
      setCreatedGame(uploadResult.game);
      setTitle('');
      setDescription('');
      setHtml('');
      setSelectedFile(null);
      setFileName(null);
      setCoverCandidates([]);
      setCoverIndex(0);
      setCustomCoverUrl('');
      setCoverMode('auto');
      lastSearchedTitleRef.current = '';
    } catch {
      setError('Network error while uploading HTML game.');
    } finally {
      setSubmitting(false);
      setUploadProgress(null);
    }
  };

  if (!authReady) {
    return (
      <section className="p-6 max-w-2xl mx-auto w-full">
        <div
          className="rounded-xl border p-8 text-center"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Checking owner authorization...
          </p>
        </div>
      </section>
    );
  }

  if (!isOwner) {
    return (
      <section className="p-5 sm:p-6 max-w-2xl mx-auto w-full">
        <div
          className="rounded-xl border p-8 text-center space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div
            className="w-12 h-12 rounded-xl mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--bg-subtle)', color: authUser ? '#dc2626' : 'var(--accent)' }}
          >
            {authUser ? (
              <ShieldAlert className="w-6 h-6" aria-hidden="true" />
            ) : (
              <Lock className="w-6 h-6" aria-hidden="true" />
            )}
          </div>

          <div>
            <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Owner-Only Game Uploads
            </h1>
            {authUser ? (
              <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
                Signed in as <strong style={{ color: 'var(--text-primary)' }}>{authUser.email || 'another account'}</strong>. Uploading and deleting custom games is locked strictly to the site owner.
              </p>
            ) : (
              <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
                Uploading custom HTML5 games is restricted to the site owner. Sign in with the owner Google account to unlock uploads.
              </p>
            )}
          </div>

          {authError && (
            <div
              role="alert"
              className="p-3 rounded-lg border text-xs text-left"
              style={{ borderColor: '#dc2626', color: '#dc2626' }}
            >
              {authError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {!authUser ? (
              <button
                type="button"
                onClick={handleOwnerSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>{signingIn ? 'Signing In...' : 'Sign in with Google'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleOwnerSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>{signingIn ? 'Switching...' : 'Switch Google Account'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="p-5 sm:p-6 max-w-4xl mx-auto w-full">
      <div className="pb-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3" style={{ borderColor: 'var(--border-hairline)' }}>
        <div>
          <h1
            className="text-xl sm:text-2xl font-bold tracking-tight"
            style={{ color: 'var(--text-primary)', textWrap: 'balance' }}
          >
            Upload HTML5 Game
          </h1>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Signed in as owner <strong style={{ color: 'var(--text-primary)' }}>{authUser?.email}</strong>. Uploaded games are saved on the server for instant play.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onSignOut()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border self-start sm:self-center cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-hairline)',
            color: 'var(--text-primary)',
          }}
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>

      {createdGame && (
        <div
          className="mt-6 p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--accent)',
          }}
        >
          <div className="flex items-center gap-3">
            {createdGame.coverUrl ? (
              <img
                src={createdGame.coverUrl}
                alt={`${createdGame.title} cover art`}
                className="w-16 h-10 rounded-md object-cover shrink-0 border"
                style={{ borderColor: 'var(--border-hairline)' }}
              />
            ) : (
              <CheckCircle2 className="w-5 h-5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            )}
            <div>
              <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                &ldquo;{createdGame.title}&rdquo; added to your arcade library
              </p>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {createdGame.category} · {formatFileSize(createdGame.sizeBytes)}
                {createdGame.coverUrl ? ' · Online cover saved' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onPlayGame(createdGame)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Launch Game</span>
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-6">
        {/* Dropzone */}
        <label
          htmlFor="html-file-input"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className="block rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition-colors duration-150"
          style={{
            backgroundColor: dragging ? 'var(--accent-soft)' : 'var(--bg-surface)',
            borderColor: dragging ? 'var(--accent)' : 'var(--border-hairline)',
          }}
        >
          <Upload className="w-7 h-7 mx-auto" style={{ color: 'var(--accent)' }} aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {fileName ? `Loaded: ${fileName}` : 'Drop an .html game file here, or click to browse'}
          </p>
          <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            Supports single-file HTML5 / Canvas / WebGL games up to 600 MB
          </p>
          <input
            id="html-file-input"
            type="file"
            accept=".html,.htm,text/html"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="upload-title" className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Game Title *
            </label>
            <input
              id="upload-title"
              type="text"
              required
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Slope Offline"
              className="w-full px-3.5 py-2 text-sm rounded-lg border outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="upload-category" className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Category
            </label>
            <select
              id="upload-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as GameCategory)}
              className="w-full px-3.5 py-2 text-sm rounded-lg border outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="upload-description" className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Short Description
            </label>
            <input
              id="upload-description"
              type="text"
              maxLength={220}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional summary shown in the library"
              className="w-full px-3.5 py-2 text-sm rounded-lg border outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="upload-controls" className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Controls Hint
            </label>
            <input
              id="upload-controls"
              type="text"
              maxLength={80}
              value={controls}
              onChange={(e) => setControls(e.target.value)}
              placeholder="WASD / Mouse"
              className="w-full px-3.5 py-2 text-sm rounded-lg border outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        {/* Cover Art Preview & Auto-Fetch */}
        <div
          className="p-4 rounded-xl border flex flex-col sm:flex-row gap-4 items-start sm:items-center"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div
            className="w-full sm:w-44 aspect-video rounded-lg border overflow-hidden shrink-0 flex items-center justify-center relative"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-hairline)',
            }}
          >
            {previewCoverSrc ? (
              <img
                src={previewCoverSrc}
                alt="Fetched game cover preview"
                onError={() => {
                  if (!customCoverUrl.trim() && coverCandidates.length > 1) {
                    setCoverIndex((prev) => (prev + 1) % coverCandidates.length);
                  }
                }}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="text-center px-3">
                <ImageIcon className="w-5 h-5 mx-auto" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {coverMode === 'none'
                    ? 'Default artwork'
                    : searchingCover
                    ? 'Searching online...'
                    : 'Auto-fetches from title'}
                </p>
              </div>
            )}
          </div>

          <div className="flex-1 w-full space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Cover Artwork {activeCandidate && !customCoverUrl.trim() ? `(${activeCandidate.source})` : ''}
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Automatically searches online based on the game title and caches locally.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCoverMode('auto');
                    setCustomCoverUrl('');
                    void searchCoverOnline(title);
                  }}
                  disabled={searchingCover || title.trim().length < 2}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <RefreshCw className={`w-3 h-3 ${searchingCover ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>Find Cover</span>
                </button>

                {coverCandidates.length > 1 && coverMode !== 'none' && !customCoverUrl.trim() && (
                  <button
                    type="button"
                    onClick={() => setCoverIndex((prev) => (prev + 1) % coverCandidates.length)}
                    className="px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Next ({(coverIndex % coverCandidates.length) + 1}/{coverCandidates.length})
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (coverMode === 'none') {
                      setCoverMode('auto');
                      if (title.trim().length >= 2) void searchCoverOnline(title);
                    } else {
                      setCoverMode('none');
                      setCustomCoverUrl('');
                    }
                  }}
                  className="px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-hairline)',
                    color: coverMode === 'none' ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  {coverMode === 'none' ? 'Enable Auto Cover' : 'Skip Cover'}
                </button>
              </div>
            </div>

            <input
              type="url"
              value={customCoverUrl}
              onChange={(e) => {
                setCoverMode('auto');
                setCustomCoverUrl(e.target.value);
              }}
              placeholder="Optional: paste a custom image URL instead..."
              aria-label="Optional custom cover image URL"
              className="w-full px-3 py-1.5 text-xs rounded-lg border outline-none"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="upload-html" className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              HTML Source Code {selectedFile ? '(Selected File)' : '*'}
            </label>
            <div className="flex items-center gap-3">
              {selectedFile && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    setFileName(null);
                    setHtml('');
                  }}
                  className="text-xs font-medium cursor-pointer hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Clear File
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setFileName(null);
                  setHtml(STARTER_TEMPLATE);
                  if (!title.trim()) setTitle('Tap Target Mini');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Insert Starter Template</span>
              </button>
            </div>
          </div>

          {selectedFile && selectedFile.size > INLINE_EDITOR_LIMIT_BYTES ? (
            <div
              className="w-full p-5 rounded-lg border text-sm"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-secondary)',
              }}
            >
              <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                Ready to stream {selectedFile.name} ({formatFileSize(selectedFile.size)})
              </p>
              <p className="mt-1 text-xs">
                Large HTML5 bundles over 2 MB stream directly from disk to the server without loading into the code editor.
              </p>
            </div>
          ) : (
            <textarea
              id="upload-html"
              required={!selectedFile}
              rows={8}
              value={html}
              onChange={(e) => {
                if (selectedFile) {
                  setSelectedFile(null);
                  setFileName(null);
                }
                setHtml(e.target.value);
              }}
              placeholder="<!doctype html><html>...</html>"
              className="w-full p-3.5 text-xs font-mono-tabular rounded-lg border outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
                color: 'var(--text-primary)',
              }}
            />
          )}
        </div>

        {uploadProgress !== null && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-secondary)' }}>
              <span>Uploading game bundle...</span>
              <span className="tabular-nums font-medium">{uploadProgress}%</span>
            </div>
            <div className="w-full h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--bg-subtle)' }}>
              <div
                className="h-full transition-all duration-150"
                style={{ width: `${uploadProgress}%`, backgroundColor: 'var(--accent)' }}
              />
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="p-3.5 rounded-lg border text-sm" style={{ borderColor: '#dc2626', color: '#dc2626' }}>
            {error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-lg cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>{submitting ? 'Uploading Game...' : 'Upload to Library'}</span>
          </button>
        </div>
      </form>
    </section>
  );
}
