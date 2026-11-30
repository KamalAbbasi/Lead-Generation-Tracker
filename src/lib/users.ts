// User store — Vercel KV in production, JSON file locally.
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';

// ---- Types ----

export type Permission = 'warm' | 'cold' | 'reports';
export type Department = 'Business Development' | 'Marketing' | 'Development' | 'Design' | 'Admin';
export type AccessDuration = '3months' | '6months' | '9months' | 'always';

export interface User {
  id: number;
  username: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  email: string;
  jobRole: string;
  department: Department;
  permissions: Permission[];
  accessDuration: AccessDuration;
  activationDate: string;
  expirationDate: string | null;
  accessStart: string;
  accessEnd: string;
  photoPath: string | null;
  isAdmin: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type UserPublic = Omit<User, 'passwordHash'>;

export interface CreateUserInput {
  username: string;
  password: string;
  firstName: string;
  lastName: string;
  email?: string;
  jobRole: string;
  department: Department;
  permissions: Permission[];
  accessDuration: AccessDuration;
  accessStart: string;
  accessEnd: string;
  isAdmin?: boolean;
}

export interface UpdateUserInput {
  username?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  jobRole?: string;
  department?: Department;
  permissions?: Permission[];
  accessDuration?: AccessDuration;
  accessStart?: string;
  accessEnd?: string;
  photoPath?: string | null;
  isAdmin?: boolean;
  isActive?: boolean;
}

// ---- Storage ----

interface Store { version: number; nextId: number; users: User[] }

const KV_KEY = 'er:users:store';

// Module-level cache shared across requests on the same Lambda instance.
let instanceCache: Store | null = null;
// kvReadFailed: kv.get threw (network error, rate limit, etc.) — real state unknown.
// kvKeyAbsent:  kv.get returned null — key does not exist → safe to seed on first deploy.
// ensureAdminExists only seeds when kvKeyAbsent is true (or local file is missing).
// It NEVER seeds when kvReadFailed is true, preventing accidental user data wipe.
let kvReadFailed = false;
let kvKeyAbsent = false;

export function useKV(): boolean {
  return !!(process.env.VERCEL && process.env.KV_REST_API_URL);
}

async function readStore(): Promise<Store> {
  if (instanceCache) return JSON.parse(JSON.stringify(instanceCache));
  kvReadFailed = false;
  kvKeyAbsent = false;

  if (useKV()) {
    try {
      const { kv } = await import('@vercel/kv');
      const data = await kv.get<Store>(KV_KEY);
      if (data === null) {
        // Key truly does not exist yet — first deployment or key was manually deleted.
        kvKeyAbsent = true;
        return { version: 1, nextId: 1, users: [] };
      }
      instanceCache = data;
      return JSON.parse(JSON.stringify(data));
    } catch (e) {
      console.error('[users] KV read failed:', e);
      kvReadFailed = true;
      return { version: 1, nextId: 1, users: [] };
    }
  }

  // Local: JSON file
  const dataDir = path.join(process.cwd(), 'data');
  const dataFile = path.join(dataDir, 'users.json');
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(dataFile)) return { version: 1, nextId: 1, users: [] };
    const store = JSON.parse(fs.readFileSync(dataFile, 'utf-8')) as Store;
    instanceCache = store;
    return JSON.parse(JSON.stringify(store));
  } catch {
    return { version: 1, nextId: 1, users: [] };
  }
}

async function writeStore(store: Store): Promise<void> {
  if (useKV()) {
    // Throws on failure — callers must handle this so the UI sees an error
    // instead of showing success while the actual KV still holds old data.
    const { kv } = await import('@vercel/kv');
    await kv.set(KV_KEY, store);
    instanceCache = JSON.parse(JSON.stringify(store));
    return;
  }

  // Local: JSON file
  instanceCache = JSON.parse(JSON.stringify(store));
  const dataDir = path.join(process.cwd(), 'data');
  const dataFile = path.join(dataDir, 'users.json');
  try {
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(dataFile, JSON.stringify(store, null, 2), 'utf-8');
  } catch (e) {
    console.error('[users] file write failed:', e);
  }
}

// ---- Admin bootstrap ----

let bootstrapped = false;
export async function ensureAdminExists(): Promise<void> {
  if (bootstrapped) return;
  bootstrapped = true;
  const store = await readStore();
  if (store.users.length > 0) return;
  // On Vercel: only seed when the KV key is confirmed absent (first deploy).
  // Any other outcome — read error, key exists but somehow empty — skips seeding
  // so we never accidentally wipe real user data with the hardcoded default admin.
  if (kvReadFailed) {
    console.warn('[users] Skipping admin seed — KV read failed, real state unknown');
    return;
  }
  if (useKV() && !kvKeyAbsent) {
    console.warn('[users] Skipping admin seed — KV key exists (empty store is unexpected)');
    return;
  }
  const hash = await bcrypt.hash('East.1234', 12);
  const now = new Date().toISOString();
  const admin: User = {
    id: 1,
    username: 'Kamal Uddin',
    passwordHash: hash,
    firstName: 'Kamal',
    lastName: 'Uddin',
    email: '',
    jobRole: 'Administrator',
    department: 'Admin',
    permissions: ['warm', 'cold', 'reports'],
    accessDuration: 'always',
    activationDate: now.slice(0, 10),
    expirationDate: null,
    accessStart: '00:00',
    accessEnd: '23:59',
    photoPath: null,
    isAdmin: true,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  store.users = [admin];
  store.nextId = 2;
  await writeStore(store);
}

// ---- Expiration helpers ----

function calcExpirationDate(activationDate: string, duration: AccessDuration): string | null {
  if (duration === 'always') return null;
  const months = duration === '3months' ? 3 : duration === '6months' ? 6 : 9;
  const d = new Date(activationDate);
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

function strip(u: User): UserPublic {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash: _, ...pub } = u;
  return pub;
}

// ---- CRUD ----

export async function getAllUsers(): Promise<UserPublic[]> {
  const { users } = await readStore();
  return users.map(strip);
}

export async function getUserById(id: number): Promise<UserPublic | null> {
  const { users } = await readStore();
  const u = users.find(u => u.id === id);
  return u ? strip(u) : null;
}

export async function getUserByUsername(username: string): Promise<User | null> {
  const { users } = await readStore();
  return users.find(u => u.username.toLowerCase() === username.toLowerCase()) ?? null;
}

export async function createUser(input: CreateUserInput): Promise<UserPublic> {
  const store = await readStore();
  if (store.users.some(u => u.username.toLowerCase() === input.username.toLowerCase())) {
    throw new Error('Username already exists');
  }
  const hash = await bcrypt.hash(input.password, 12);
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const user: User = {
    id: store.nextId,
    username: input.username,
    passwordHash: hash,
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email || '',
    jobRole: input.jobRole || '',
    department: input.department,
    permissions: input.permissions,
    accessDuration: input.accessDuration,
    activationDate: today,
    expirationDate: calcExpirationDate(today, input.accessDuration),
    accessStart: input.accessStart,
    accessEnd: input.accessEnd,
    photoPath: null,
    isAdmin: input.isAdmin ?? false,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  store.users.push(user);
  store.nextId++;
  await writeStore(store);
  return strip(user);
}

export async function updateUser(id: number, input: UpdateUserInput): Promise<UserPublic> {
  const store = await readStore();
  const idx = store.users.findIndex(u => u.id === id);
  if (idx === -1) throw new Error('User not found');
  const user = { ...store.users[idx] };

  if (input.username !== undefined && input.username !== user.username) {
    if (store.users.some(u => u.id !== id && u.username.toLowerCase() === input.username!.toLowerCase())) {
      throw new Error('Username already taken');
    }
    user.username = input.username;
  }
  if (input.password) user.passwordHash = await bcrypt.hash(input.password, 12);
  if (input.firstName !== undefined) user.firstName = input.firstName;
  if (input.lastName !== undefined) user.lastName = input.lastName;
  if (input.email !== undefined) user.email = input.email;
  if (input.jobRole !== undefined) user.jobRole = input.jobRole;
  if (input.department !== undefined) user.department = input.department;
  if (input.permissions !== undefined) user.permissions = input.permissions;
  if (input.photoPath !== undefined) user.photoPath = input.photoPath;
  if (input.isAdmin !== undefined) user.isAdmin = input.isAdmin;
  if (input.isActive !== undefined) user.isActive = input.isActive;

  if (input.accessDuration !== undefined) {
    user.accessDuration = input.accessDuration;
    user.expirationDate = calcExpirationDate(user.activationDate, input.accessDuration);
  }
  if (input.accessStart !== undefined) user.accessStart = input.accessStart;
  if (input.accessEnd !== undefined) user.accessEnd = input.accessEnd;

  user.updatedAt = new Date().toISOString();
  store.users[idx] = user;
  await writeStore(store);
  return strip(user);
}

export async function deleteUser(id: number): Promise<void> {
  const store = await readStore();
  const idx = store.users.findIndex(u => u.id === id);
  if (idx === -1) throw new Error('User not found');
  if (store.users[idx].isAdmin && store.users.filter(u => u.isAdmin).length === 1) {
    throw new Error('Cannot delete the only administrator');
  }
  store.users.splice(idx, 1);
  await writeStore(store);
}

export async function verifyPassword(username: string, password: string): Promise<User | null> {
  const user = await getUserByUsername(username);
  if (!user) return null;
  const ok = await bcrypt.compare(password, user.passwordHash);
  return ok ? user : null;
}

// ---- PKT time check ----

export function getCurrentPKTTime(): string {
  const now = new Date();
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const pktMs = utcMs + 5 * 3600000;
  const pkt = new Date(pktMs);
  const hh = pkt.getHours().toString().padStart(2, '0');
  const mm = pkt.getMinutes().toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

export function isWithinAccessWindow(accessStart: string, accessEnd: string, currentPKT?: string): boolean {
  const now = currentPKT ?? getCurrentPKTTime();
  return now >= accessStart && now <= accessEnd;
}

export function isAccountExpired(expirationDate: string | null): boolean {
  if (!expirationDate) return false;
  const today = new Date().toISOString().slice(0, 10);
  return today > expirationDate;
}
