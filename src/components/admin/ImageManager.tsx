'use client';

import SafeImage from '@/components/SafeImage';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import type { PropertyImage } from '@/lib/database.types';

const BUCKET = 'property-images';

// Fotos nuevas: si son muy grandes se reducen en el navegador antes de subirlas
// (lado mayor de 2560 px, JPEG de buena calidad). La foto se conserva completa,
// sin recortes. Si algo falla al procesarla, se sube el archivo original.
const MAX_SIDE = 2560;
const KEEP_IF_UNDER_BYTES = 800 * 1024;

async function optimizeForUpload(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = document.createElement('img');
    img.src = url;
    await img.decode();
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return file;

    const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    if (scale === 1 && file.size <= KEEP_IF_UNDER_BYTES) return file;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85)
    );
    if (!blob || blob.size >= file.size) return file;

    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg' });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function ImageManager({
  propertyId,
  images,
}: {
  propertyId: string;
  images: PropertyImage[];
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [items, setItems] = useState<PropertyImage[]>(images);
  const dragIndex = useRef<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);

  const idsKey = images.map((i) => i.id).join(',');
  useEffect(() => {
    setItems(images);
    // Resync solo cuando cambia el conjunto de fotos (subir/eliminar).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  const ACCEPTED_EXT = ['png', 'jpg', 'jpeg', 'webp'];

  function isAllowed(file: File) {
    if (file.type.startsWith('image/')) return true;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    return ACCEPTED_EXT.includes(ext);
  }

  async function uploadFiles(files: FileList) {
    const supabase = createClient();
    setBusy(true);
    setError('');
    try {
      let orden = items.length;
      for (const file of Array.from(files)) {
        if (!isAllowed(file)) {
          throw new Error(`Formato no permitido: ${file.name}. Usa PNG, JPG, JPEG o WEBP.`);
        }
        const toUpload = await optimizeForUpload(file);
        const ext = toUpload.name.split('.').pop() ?? 'jpg';
        const path = `${propertyId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, toUpload);
        if (upErr) throw upErr;
        const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(path);
        const { error: insErr } = await supabase
          .from('property_images')
          .insert({ property_id: propertyId, url: pub.publicUrl, orden: orden++ });
        if (insErr) throw insErr;
      }
      if (fileRef.current) fileRef.current.value = '';
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al subir imágenes');
    } finally {
      setBusy(false);
    }
  }

  async function remove(img: PropertyImage) {
    if (!confirm('Eliminar esta imagen?')) return;
    const supabase = createClient();
    setBusy(true);
    try {
      await supabase.from('property_images').delete().eq('id', img.id);
      const marker = `/${BUCKET}/`;
      const idx = img.url.indexOf(marker);
      if (idx !== -1) {
        const path = img.url.slice(idx + marker.length);
        await supabase.storage.from(BUCKET).remove([path]);
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  function onDragStart(i: number) {
    dragIndex.current = i;
    setDragging(i);
  }

  function onDragEnter(i: number) {
    const from = dragIndex.current;
    if (from === null || from === i) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(i, 0, moved);
      return next;
    });
    dragIndex.current = i;
    setDragging(i);
  }

  async function onDragEnd() {
    dragIndex.current = null;
    setDragging(null);
    const supabase = createClient();
    setBusy(true);
    try {
      for (let i = 0; i < items.length; i++) {
        await supabase.from('property_images').update({ orden: i }).eq('id', items[i].id);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
      <h2 className="font-display text-lg font-semibold">Imágenes</h2>
      <p className="mt-1 text-sm text-[var(--color-muted)]">
        Sube fotos desde tu equipo (PNG, JPG, JPEG o WEBP). Arrastra las fotos para ordenarlas; la
        primera será la principal.
      </p>

      <input
        ref={fileRef}
        type="file"
        multiple
        disabled={busy}
        onChange={(e) => e.target.files && uploadFiles(e.target.files)}
        className="hidden"
      />

      <div className="mt-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[var(--color-line)] px-6 py-8 text-center transition-colors hover:border-[var(--color-gold)] hover:bg-[var(--color-sand)] disabled:opacity-60"
        >
          <span className="text-3xl">📷</span>
          <span className="text-sm font-medium">Subir fotos</span>
          <span className="text-xs text-[var(--color-muted)]">
            Haz clic para elegir una o varias fotos (PNG, JPG, JPEG, WEBP)
          </span>
        </button>
      </div>

      {busy && <p className="mt-3 text-sm text-[var(--color-muted)]">Procesando...</p>}
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {items.length > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((img, i) => (
            <div
              key={img.id}
              draggable
              onDragStart={() => onDragStart(i)}
              onDragEnter={() => onDragEnter(i)}
              onDragOver={(e) => e.preventDefault()}
              onDragEnd={onDragEnd}
              className={`group relative aspect-[4/3] cursor-move overflow-hidden rounded-lg border border-[var(--color-line)] transition-opacity ${
                dragging === i ? 'opacity-50 ring-2 ring-[var(--color-gold)]' : ''
              }`}
            >
              <SafeImage src={img.url} alt={img.alt ?? ''} fill sizes="200px" className="pointer-events-none object-cover" />
              {i === 0 && (
                <span className="absolute left-1 top-1 rounded bg-[var(--color-gold)] px-2 py-0.5 text-[10px] font-medium text-white">
                  Principal
                </span>
              )}
              <button
                type="button"
                onClick={() => remove(img)}
                className="absolute right-1 top-1 rounded bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100"
              >
                Eliminar
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
