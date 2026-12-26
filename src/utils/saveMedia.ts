declare global {
  interface Window {
    AndroidMediaSaver?: {
      saveMedia: (
        base64Data: string,
        mimeType: string,
        fileName: string
      ) => boolean;
    };
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode media blob'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Read failed'));
    reader.readAsDataURL(blob);
  });
}

function triggerBrowserDownload(url: string, fileName: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Saves a Blob directly to the device gallery on Android APK (via native MediaStore bridge)
 * or triggers an immediate browser download on Web/PWA.
 */
export async function saveMediaBlob(
  blob: Blob,
  mimeType: string,
  fileName: string
): Promise<boolean> {
  const nativeSaver =
    typeof window !== 'undefined' ? window.AndroidMediaSaver : undefined;

  if (nativeSaver && typeof nativeSaver.saveMedia === 'function') {
    try {
      const base64 = await blobToBase64(blob);
      const ok = nativeSaver.saveMedia(base64, mimeType, fileName);
      if (ok) return true;
    } catch {
      // Fall back to standard download below
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    triggerBrowserDownload(url, fileName);
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  } catch {
    return false;
  }
}
