import React, { useEffect, useState } from 'react';
import { Image, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import { proofObjectUrl, proofSource } from '../../services/api';

export default function ProofImage({ url, style }) {
  const riderId = useSelector(state => state.auth.user?.role === 'rider' ? state.auth.user.id : null);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || !riderId || !url) return undefined;
    let cancelled = false;
    let objectUrl;
    proofObjectUrl(url).then(value => {
      if (!value) return;
      if (cancelled) URL.revokeObjectURL(value);
      else { objectUrl = value; setPreview({ url, riderId, uri: value }); }
    }).catch(() => {});
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url, riderId]);
  if (!riderId || !url) return null;
  const source = Platform.OS !== 'web' ? proofSource(url)
    : preview?.url === url && preview.riderId === riderId ? { uri: preview.uri } : null;
  return source ? <Image source={source} style={style} resizeMode="cover" accessibilityLabel="Proof of delivery" accessibilityIgnoresInvertColors /> : null;
}
