import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

export type RosterStudent = { id: string; name: string; hall_ticket_no: string; branch?: string | null; year?: string | number | null };
export type ClassClub = {
  id: string; name: string; kind: 'class' | 'club'; students: RosterStudent[];
  branch: string | null; year: number | null; section?: string | null; semester?: number | null; can_edit: boolean;
};

export function useClassClubs() {
  const { getAuthHeaders } = useAuth();
  const [groups, setGroups] = useState<ClassClub[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [error, setError] = useState('');

  const request = async (path: string, options?: RequestInit) => {
    const response = await fetch('/api/student-groups' + path, {
      credentials: 'include', ...options,
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json', ...options?.headers },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Request failed.');
    return data;
  };
  const refresh = async () => {
    try { setGroups(await request('')); setError(''); }
    catch (e) { setError((e as Error).message); }
  };
  useEffect(() => {
    void refresh();
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  const update = (group: ClassClub) => {
    setGroups(old => old.some(g => g.id === group.id)
      ? old.map(g => g.id === group.id ? group : g) : [...old, group]);
  };
  return { groups, selectedId, setSelectedId, group: groups.find(g => g.id === selectedId),
    update, request, error, refresh };
}

export type ClassClubState = ReturnType<typeof useClassClubs>;
