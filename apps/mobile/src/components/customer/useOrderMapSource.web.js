import { useEffect, useState } from 'react';

// Browser image requests cannot carry the API's Authorization header.
export default function useOrderMapSource(source) {
  const uri = source?.uri;
  const authorization = source?.headers?.Authorization;
  const [image, setImage] = useState(null);

  useEffect(() => {
    if (!uri || !authorization) return undefined;
    const controller = new AbortController();
    let objectUrl;
    async function load() {
      try {
        const response = await fetch(uri, {
          headers: { Authorization: authorization }, signal: controller.signal,
        });
        if (!response.ok) return;
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setImage({ uri, authorization, objectUrl });
      } catch {
        // The shared map renders its illustration while the image is unavailable.
      }
    }
    load();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [uri, authorization]);

  if (!authorization) return source;
  return image?.uri === uri && image.authorization === authorization ? { uri: image.objectUrl } : undefined;
}
