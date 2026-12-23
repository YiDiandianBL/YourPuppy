/**
 * Legacy liquid-glass layer. Material 3 Expressive uses flat tonal surfaces instead of
 * refraction, so this component is intentionally a no-op. Hosts keep their own M3 classes
 * until they are migrated individually.
 */
interface ReadableGlassLayerProps {
  pulse?: unknown;
  tint?: number;
  blur?: number;
}

export default function ReadableGlassLayer(_props: ReadableGlassLayerProps) {
  return null;
}
