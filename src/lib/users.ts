// User store — JSON file backed, server-side only.
// On Vercel/serverless the cwd is read-only; writes go to /tmp instead.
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
  jobRole: string;
  department: Department;
  permissions: Permission[];
  accessDuration: AccessDuration;
  activationDate: string;        // ISO date yyyy-mm-dd
  expirationDate: string | null; // ISO date or null
  accessStart: string;           // HH:MM 24h (PKT)
  accessEnd: string;             // HH:MM 24h (PKT)
  photoPath: string | null;      // e.g. '/uploads/photos/1.jpg'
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

// Vercel and other serverless platforms set VERCEL=1 and have a read-only cwd.
// We write to /tmp in those environments.
const DATA_DIR = process.env.VERCEL
  ? '/tmp/er-data'
  : path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'users.json');

interface Store { version: number; nextId: number; users: User[] }

// In-memory fallback: when the filesystem is completely unavailable we keep
// the store in RAM for the lifetime of this Lambda instance so the admin
// user stays accessible after bootstrapping even if writes fail.
let memStore: Store | null = null;

function readStore(): Store {
  if (memStore) return JSON.parse(JSON.stringify(memStore)) as Store;
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(DATA_FILE)) return { version: 1, nextId: 1, users: [] };
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8')) as Store;
  } catch {
    return { version: 1, nextId: 1, users: [] };
  }
}

function writeStore(store: Store): void {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf-8');
    memStore = null; // file is authoritative — clear the RAM copy
  } catch (e) {
    // Filesystem unavailable (e.g. read-only cwd without /tmp) — keep in RAM
    console.error('[users] writeStore failed, using in-memory store:', e);
    memStore = JSON.parse(JSON.stringify(store)) as Store;
  }
}

// ---- Admin bootstrap ----
// Seeds the administrator account if the store is empty.
// Called once on first access.
let bootstrapped = false;
export async function ensureAdminExists(): Promise<void> {
  if (bootstrapped) return;
  bootstrapped = true;
  const store = readStore();
  if (store.users.length > 0) return; // already seeded
  const hash = await bcrypt.hash('East.1234', 12);
  const now = new Date().toISOString();
  const admin: User = {
    id: 1,
    username: 'Kamal Uddin',
    passwordHash: hash,
    firstName: 'Kamal',
    lastName: 'Uddin',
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
  writeStore(store);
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

export function getAllUsers(): UserPublic[] {
  const { users } = readStore();
  return users.map(strip);
}

export function getUserById(id: number): UserPublic | null {
  const { users } = readStore();
  const u = users.find(u => u.id === id);
  return u ? strip(u) : null;
}

export function getUserByUsername(username: string): User | null {
  const { users } = readStore();
  return users.find(u => u.username.toLowerCase() === username.toLowerCase()) ?? null;
}

export async function createUser(input: CreateUserInput): Promise<UserPublic> {
  const store = readStore();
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
  writeStore(store);
  return strip(user);
}

export async function updateUser(id: number, input: UpdateUserInput): Promise<UserPublic> {
  const store = readStore();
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
  writeStore(store);
  return strip(user);
}

export function deleteUser(id: number): void {
  const store = readStore();
  const idx = store.users.findIndex(u => u.id === id);
  if (idx === -1) throw new Error('User not found');
  if (store.users[idx].isAdmin && store.users.filter(u => u.isAdmin).length === 1) {
    throw new Error('Cannot delete the only administrator');
  }
  store.users.splice(idx, 1);
  writeStore(store);
}

export async function verifyPassword(username: string, password: string): Promise<User | null> {
  const user = getUserByUsername(username);
  if (!user) return null;
  const ok = await bcrypt.compare(password, user.passwordHash);
  return ok ? user : null;
}

// ---- PKT time check ----
// Returns current time as HH:MM in Pakistan Standard Time (UTC+5).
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
