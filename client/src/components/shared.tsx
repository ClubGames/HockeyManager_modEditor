import { memo, useEffect, useMemo, useState } from 'react';
import { useEditor } from '../store';
import { cn, imageUrl } from '../utils';

export function initials(name: unknown): string {
  if (typeof name !== 'string' || !name.trim()) return '?';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export const TeamLogo = memo(function TeamLogo({
  team,
  size = 'md',
  projectId,
  className,
}: {
  team: any;
  size?: 'sm' | 'md' | 'lg';
  projectId?: string | null;
  className?: string;
}) {
  const storeProjectId = useEditor((s) => s.projectId);
  const id = projectId ?? storeProjectId;
  const [failed, setFailed] = useState(false);
  const src = id ? imageUrl(id, team?.logo) : null;
  useEffect(() => setFailed(false), [src]);
  const colors = [team?.primaryColor, team?.secondaryColor].filter(Boolean) as string[];
  const style = colors.length
    ? { background: `linear-gradient(140deg, ${colors[0]}33, rgba(8,13,19,0.65))`, color: colors[0] }
    : undefined;

  return (
    <div
      className={cn('team-logo', size === 'sm' && 'team-logo-sm', size === 'lg' && 'team-logo-lg', className)}
      style={style}
      title={typeof team?.name === 'string' ? team.name : undefined}
    >
      {src && !failed ? (
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span>{initials(team?.name)}</span>
      )}
    </div>
  );
});

export const PlayerFace = memo(function PlayerFace({
  player,
  size = 'sm',
  className,
}: {
  player: any;
  size?: 'sm' | 'lg';
  className?: string;
}) {
  const projectId = useEditor((s) => s.projectId);
  const [failed, setFailed] = useState(false);
  const src = imageUrl(projectId, player?.face);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) {
    return (
      <div className={cn(size === 'lg' ? 'player-face-fallback' : 'face-thumb', className)}>
        {size === 'lg' ? initials(player?.name) : null}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn(size === 'lg' ? 'player-face' : 'face-thumb', className)}
    />
  );
});

export function useTeamMap() {
  const teams = useEditor((s) => s.docs.roster?.teams) as any[] | undefined;
  return useMemo(() => {
    const map = new Map<string, any>();
    (teams || []).forEach((team) => {
      if (team && typeof team.id === 'string') map.set(team.id, team);
    });
    return map;
  }, [teams]);
}
