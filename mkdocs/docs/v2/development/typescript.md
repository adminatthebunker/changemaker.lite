# TypeScript Best Practices

Comprehensive TypeScript guide for Changemaker Lite V2, covering type system fundamentals, common patterns, and V2-specific conventions.

## Overview

Changemaker Lite V2 uses **TypeScript 5.x** with **strict mode** enabled for maximum type safety.

**Benefits:**
- Catch errors at compile time
- Better IDE autocomplete and refactoring
- Self-documenting code
- Safer refactoring

This guide covers TypeScript best practices specific to V2 development.

## Type System Fundamentals

### Primitives

```typescript
// Basic types
const name: string = 'John';
const age: number = 30;
const isActive: boolean = true;
const data: null = null;
const value: undefined = undefined;

// Arrays
const numbers: number[] = [1, 2, 3];
const emails: Array<string> = ['a@example.com', 'b@example.com'];

// Tuples
const userTuple: [number, string] = [1, 'John'];
const coordinate: [number, number] = [51.5074, -0.1278];
```

### Objects

```typescript
// Object literal
const user: { id: number; email: string } = {
  id: 1,
  email: 'john@example.com'
};

// Interface (preferred for reusable types)
interface User {
  id: number;
  email: string;
  name?: string; // Optional property
  readonly role: string; // Read-only property
}

// Type alias (for unions, intersections, utilities)
type UserRole = 'USER' | 'ADMIN' | 'SUPER_ADMIN';
```

### Functions

```typescript
// Function declaration
function greet(name: string): string {
  return `Hello, ${name}`;
}

// Arrow function
const add = (a: number, b: number): number => a + b;

// Optional parameters
function log(message: string, level?: string): void {
  console.log(`[${level ?? 'INFO'}] ${message}`);
}

// Default parameters
function paginate(page: number = 1, limit: number = 50) {
  return { page, limit };
}

// Rest parameters
function sum(...numbers: number[]): number {
  return numbers.reduce((total, n) => total + n, 0);
}

// Async functions
async function fetchUser(id: number): Promise<User> {
  const response = await fetch(`/api/users/${id}`);
  return response.json();
}
```

### Unions and Intersections

```typescript
// Union (OR)
type Status = 'pending' | 'active' | 'completed';
type ID = number | string;

function printId(id: ID) {
  if (typeof id === 'string') {
    console.log(id.toUpperCase());
  } else {
    console.log(id.toFixed(2));
  }
}

// Intersection (AND)
type Timestamped = {
  createdAt: Date;
  updatedAt: Date;
};

type User = {
  id: number;
  email: string;
} & Timestamped;

// User has: id, email, createdAt, updatedAt
```

### Generics

```typescript
// Generic function
function identity<T>(value: T): T {
  return value;
}

const num = identity<number>(42);
const str = identity<string>('hello');

// Generic interface
interface Response<T> {
  data: T;
  error?: string;
}

const userResponse: Response<User> = {
  data: { id: 1, email: 'john@example.com' }
};

// Generic constraints
function getProperty<T, K extends keyof T>(obj: T, key: K): T[K] {
  return obj[key];
}

const user = { id: 1, email: 'john@example.com' };
const email = getProperty(user, 'email'); // Type: string
```

### Utility Types

```typescript
// Partial - Makes all properties optional
type UpdateUserInput = Partial<User>;

// Pick - Select specific properties
type UserPreview = Pick<User, 'id' | 'email'>;

// Omit - Exclude specific properties
type UserWithoutPassword = Omit<User, 'password'>;

// Required - Makes all properties required
type RequiredUser = Required<User>;

// Readonly - Makes all properties read-only
type ImmutableUser = Readonly<User>;

// Record - Object with specific key/value types
type UserMap = Record<number, User>;

// ReturnType - Extract return type of function
function getUser() {
  return { id: 1, email: 'john@example.com' };
}
type User = ReturnType<typeof getUser>;

// Parameters - Extract parameter types
function createUser(email: string, password: string) {}
type CreateUserParams = Parameters<typeof createUser>;
// [string, string]
```

## Common V2 Patterns

### Request/Response Types

**API Request:**

```typescript
// Express Request with typed params, query, body
import { Request, Response } from 'express';

interface GetUserParams {
  id: string; // Params are always strings
}

interface GetUsersQuery {
  page?: string;
  limit?: string;
  search?: string;
}

interface CreateUserBody {
  email: string;
  password: string;
  name?: string;
}

// Route handler
app.get('/users/:id', (req: Request<GetUserParams>, res: Response) => {
  const id = parseInt(req.params.id as string); // Cast to string
  // ...
});

app.get('/users', (req: Request<{}, {}, {}, GetUsersQuery>, res: Response) => {
  const page = parseInt(req.query.page ?? '1');
  const limit = parseInt(req.query.limit ?? '50');
  // ...
});

app.post('/users', (req: Request<{}, {}, CreateUserBody>, res: Response) => {
  const { email, password, name } = req.body;
  // ...
});
```

**Augmented Request (with user from JWT):**

```typescript
// api/src/types/express.d.ts
import { User } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: number;
        email: string;
        role: string;
      };
    }
  }
}

// Usage in route
app.get('/me', authenticate, (req: Request, res: Response) => {
  const userId = req.user!.id; // Non-null assertion (safe after authenticate)
  // ...
});
```

### Prisma Types

**Generated Types:**

```typescript
import { User, Campaign, Location, Prisma } from '@prisma/client';

// Model types
const user: User = {
  id: 1,
  email: 'john@example.com',
  password: 'hashed...',
  role: 'USER',
  createdAt: new Date(),
  updatedAt: new Date()
};

// Create input
const createData: Prisma.UserCreateInput = {
  email: 'john@example.com',
  password: 'hashed...',
  role: 'USER'
};

// Unchecked create (with foreign keys)
const createCampaign: Prisma.CampaignUncheckedCreateInput = {
  title: 'New Campaign',
  createdByUserId: 1 // Can set FK directly
};

// Update input
const updateData: Prisma.UserUpdateInput = {
  name: 'John Doe',
  updatedAt: new Date()
};

// Where clause
const whereClause: Prisma.UserWhereInput = {
  email: { contains: '@example.com' },
  role: { in: ['USER', 'ADMIN'] },
  createdAt: { gte: new Date('2024-01-01') }
};

// Include relations
const userWithCampaigns = await prisma.user.findUnique({
  where: { id: 1 },
  include: { campaigns: true }
});
// Type: User & { campaigns: Campaign[] }
```

**JSON Fields:**

```typescript
// Prisma model with JSON field
model Page {
  id      Int   @id @default(autoincrement())
  content Json  // JSON field
}

// Type-safe JSON usage
import { Prisma } from '@prisma/client';

interface BlockContent {
  type: string;
  data: Record<string, unknown>;
}

const blocks: BlockContent[] = [
  { type: 'text', data: { content: 'Hello' } }
];

// Cast to Prisma.InputJsonValue
await prisma.page.create({
  data: {
    content: blocks as unknown as Prisma.InputJsonValue
  }
});

// Use Prisma.JsonNull for null
await prisma.page.update({
  where: { id: 1 },
  data: {
    content: Prisma.JsonNull
  }
});
```

### Drizzle Types

**Schema Types:**

```typescript
// api/src/modules/media/db/schema.ts
import { pgTable, serial, text, integer, timestamp } from 'drizzle-orm/pg-core';

export const videos = pgTable('videos', {
  id: serial('id').primaryKey(),
  filename: text('filename').notNull(),
  title: text('title'),
  duration: integer('duration'),
  createdAt: timestamp('created_at').defaultNow().notNull()
});

// Infer types from schema
export type Video = typeof videos.$inferSelect;
export type NewVideo = typeof videos.$inferInsert;

// Usage
const video: Video = {
  id: 1,
  filename: 'video.mp4',
  title: 'My Video',
  duration: 120,
  createdAt: new Date()
};

const newVideo: NewVideo = {
  filename: 'video.mp4',
  title: 'My Video',
  duration: 120
  // id and createdAt auto-generated
};
```

### Zod Schemas

**Validation Schemas:**

```typescript
import { z } from 'zod';

// Login schema
export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(12)
});

// Infer TypeScript type from Zod schema
export type LoginInput = z.infer<typeof loginSchema>;

// Usage in route
app.post('/login', validate(loginSchema), (req: Request, res: Response) => {
  const { email, password } = req.body as LoginInput;
  // TypeScript knows email is string and password is string
});

// Complex schema
export const createCampaignSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  targetEmails: z.array(z.string().email()),
  active: z.boolean().default(false),
  settings: z.object({
    allowResponses: z.boolean(),
    moderateResponses: z.boolean()
  }).optional()
});

export type CreateCampaignInput = z.infer<typeof createCampaignSchema>;
```

### React Component Types

**Component Props:**

```typescript
// Prop types
interface UserCardProps {
  user: User;
  onEdit?: (user: User) => void;
  className?: string;
}

export function UserCard({ user, onEdit, className }: UserCardProps) {
  return (
    <div className={className} onClick={() => onEdit?.(user)}>
      {user.name}
    </div>
  );
}

// Children prop
interface LayoutProps {
  children: React.ReactNode;
  title: string;
}

export function Layout({ children, title }: LayoutProps) {
  return (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  );
}

// Generic component
interface ListProps<T> {
  items: T[];
  renderItem: (item: T) => React.ReactNode;
}

export function List<T>({ items, renderItem }: ListProps<T>) {
  return <div>{items.map(renderItem)}</div>;
}
```

**Event Handlers:**

```typescript
// Form events
function LoginForm() {
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // ...
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    console.log(e.target.value);
  };

  return (
    <form onSubmit={handleSubmit}>
      <input onChange={handleChange} />
    </form>
  );
}

// Button click
const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
  console.log(e.currentTarget);
};
```

**Hooks:**

```typescript
import { useState, useEffect, useRef } from 'react';

// useState
const [count, setCount] = useState<number>(0);
const [user, setUser] = useState<User | null>(null);

// useEffect
useEffect(() => {
  async function fetchUser() {
    const data = await api.get<User>('/user');
    setUser(data);
  }
  fetchUser();
}, []);

// useRef
const inputRef = useRef<HTMLInputElement>(null);
const timeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);

useEffect(() => {
  if (inputRef.current) {
    inputRef.current.focus();
  }
}, []);

// useReducer
type State = { count: number };
type Action = { type: 'increment' } | { type: 'decrement' };

const reducer = (state: State, action: Action): State => {
  switch (action.type) {
    case 'increment':
      return { count: state.count + 1 };
    case 'decrement':
      return { count: state.count - 1 };
  }
};

const [state, dispatch] = useReducer(reducer, { count: 0 });
```

**Zustand Store:**

```typescript
import { create } from 'zustand';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  setUser: (user: User | null) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isAuthenticated: false,

  setUser: (user) => set({
    user,
    isAuthenticated: !!user
  }),

  logout: () => set({
    user: null,
    isAuthenticated: false
  })
}));

// Usage
const { user, setUser, logout } = useAuthStore();
```

## Type Safety

### Avoiding `any`

**Never use `any`** (ESLint rule enforced):

**Bad:**
```typescript
function processData(data: any) {
  return data.foo.bar; // No type safety
}
```

**Good:**
```typescript
// Use unknown if type is truly unknown
function processData(data: unknown) {
  if (isValidData(data)) {
    return data.foo.bar; // Safe after type guard
  }
  throw new Error('Invalid data');
}

function isValidData(data: unknown): data is { foo: { bar: string } } {
  return (
    typeof data === 'object' &&
    data !== null &&
    'foo' in data &&
    typeof data.foo === 'object' &&
    data.foo !== null &&
    'bar' in data.foo
  );
}

// Or define proper interface
interface ValidData {
  foo: { bar: string };
}

function processData(data: ValidData) {
  return data.foo.bar;
}
```

### Type Assertions

Use type assertions carefully:

**Good:**
```typescript
// When you know more than TypeScript
const input = document.getElementById('email') as HTMLInputElement;

// Safer: Use type guard
if (input instanceof HTMLInputElement) {
  input.value = 'test@example.com';
}
```

**Bad:**
```typescript
// Dangerous: Could be wrong
const data = response.data as User;

// Better: Validate first
const data = validateUser(response.data);
```

### Non-null Assertion

Use `!` only when TypeScript can't infer non-null:

**Good:**
```typescript
// After authentication middleware
app.get('/me', authenticate, (req, res) => {
  const userId = req.user!.id; // Safe: authenticate ensures user exists
});

// After null check
const user = await prisma.user.findUnique({ where: { id: 1 } });
if (!user) {
  throw new Error('User not found');
}
console.log(user!.email); // Safe: null checked above
```

**Bad:**
```typescript
// Dangerous: Could be null
const user = await prisma.user.findUnique({ where: { id: 1 } });
console.log(user!.email); // Could crash if user is null
```

### Type Guards

Create type guards for runtime validation:

```typescript
// Type guard function
function isUser(obj: unknown): obj is User {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    'id' in obj &&
    'email' in obj &&
    typeof obj.id === 'number' &&
    typeof obj.email === 'string'
  );
}

// Usage
function processUser(data: unknown) {
  if (isUser(data)) {
    console.log(data.email); // TypeScript knows data is User
  }
}

// Discriminated union
type Shape =
  | { kind: 'circle'; radius: number }
  | { kind: 'square'; size: number };

function area(shape: Shape): number {
  switch (shape.kind) {
    case 'circle':
      return Math.PI * shape.radius ** 2; // TS knows: radius exists
    case 'square':
      return shape.size ** 2; // TS knows: size exists
  }
}
```

## Common V2 Gotchas

### Express Params as String or String[]

**Problem:** `req.params.id` type is `string | string[]` in Express 5.

**Solution:**

```typescript
// Cast to string (if you expect single value)
const id = parseInt(req.params.id as string);

// Or check type
const rawId = req.params.id;
const id = typeof rawId === 'string' ? parseInt(rawId) : undefined;
```

### useRef with Undefined

**Problem:** `useRef<T>()` requires explicit undefined.

**Solution:**

```typescript
// Good
const ref = useRef<HTMLInputElement>(undefined);
const ref = useRef<HTMLInputElement | null>(null);

// Bad
const ref = useRef<HTMLInputElement>(); // Type error
```

### Prisma JSON Fields

**Problem:** JSON arrays need cast.

**Solution:**

```typescript
import { Prisma } from '@prisma/client';

// Cast array to Prisma.InputJsonValue
const blocks: Block[] = [...];
await prisma.page.create({
  data: {
    content: blocks as unknown as Prisma.InputJsonValue
  }
});

// Use Prisma.JsonNull for null
await prisma.page.update({
  where: { id: 1 },
  data: { content: Prisma.JsonNull }
});
```

### Mixing ?? and ||

**Problem:** Cannot mix `??` and `||` without parentheses.

**Solution:**

```typescript
// Error
const value = a ?? b || c;

// Good
const value = (a ?? b) || c;
const value = a ?? (b || c);
```

### Record<string, unknown> Cast

**Problem:** Need to cast via `unknown` first.

**Solution:**

```typescript
// Error
const obj: Record<string, unknown> = someData;

// Good
const obj = someData as unknown as Record<string, unknown>;
```

### dayjs via Ant Design

**Problem:** dayjs available transitively.

**Solution:**

```typescript
// No need to install dayjs separately
import dayjs from 'dayjs'; // Available via antd
```

### req.user Name Field

**Problem:** JWT only has `id`, `email`, `role` (no `name`).

**Solution:**

```typescript
// JWT payload
interface JWTPayload {
  id: number;
  email: string;
  role: string;
}

// Augmented request
declare global {
  namespace Express {
    interface Request {
      user?: JWTPayload; // Not full User
    }
  }
}

// If you need name, fetch from database
const user = await prisma.user.findUnique({
  where: { id: req.user!.id }
});
console.log(user?.name);
```

### API Import Pattern

**Problem:** Named export, not default.

**Solution:**

```typescript
// Good
import { api } from '../lib/api';

// Bad
import api from '../lib/api'; // Error
```

### Unchecked Create/Update

**Problem:** Setting foreign keys directly.

**Solution:**

```typescript
// Use Unchecked variants
const data: Prisma.CampaignUncheckedCreateInput = {
  title: 'Campaign',
  createdByUserId: 1 // Can set FK directly
};

// Regular CreateInput requires nested create
const data: Prisma.CampaignCreateInput = {
  title: 'Campaign',
  createdBy: {
    connect: { id: 1 }
  }
};
```

## Type Utilities

### Custom Utility Types

```typescript
// Make specific fields optional
type PartialBy<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

type UpdateUserInput = PartialBy<User, 'name' | 'email'>;
// id required, name and email optional

// Make specific fields required
type RequiredBy<T, K extends keyof T> = Omit<T, K> & Required<Pick<T, K>>;

type UserWithEmail = RequiredBy<User, 'email'>;
// All fields optional except email

// Deep partial
type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

// Nullable
type Nullable<T> = T | null;

type NullableUser = Nullable<User>;
// User | null
```

### Type Extraction

```typescript
// Extract specific keys
type UserKeys = keyof User;
// 'id' | 'email' | 'password' | 'role' | ...

// Extract value types
type UserEmail = User['email'];
// string

// Extract function return type
function getUser() {
  return { id: 1, email: 'john@example.com' };
}

type User = ReturnType<typeof getUser>;
// { id: number; email: string }

// Extract promise result type
async function fetchUser(): Promise<User> {
  // ...
}

type FetchUserResult = Awaited<ReturnType<typeof fetchUser>>;
// User (not Promise<User>)
```

## Performance

### Build Times

**Optimize tsconfig.json:**

```json
{
  "compilerOptions": {
    "skipLibCheck": true, // Skip type checking node_modules
    "incremental": true,  // Enable incremental compilation
    "tsBuildInfoFile": ".tsbuildinfo" // Cache file
  }
}
```

**Type-check without emit:**

```bash
# Faster than full build
npx tsc --noEmit
```

### Type Inference

Let TypeScript infer when possible:

**Good:**
```typescript
// TypeScript infers string[]
const emails = users.map(u => u.email);

// TypeScript infers number
const total = amounts.reduce((sum, n) => sum + n, 0);
```

**Bad:**
```typescript
// Unnecessary explicit type
const emails: string[] = users.map(u => u.email);
```

## Migration from JavaScript

### Gradual Typing

Add types incrementally:

**Step 1:** Allow implicit any

```json
{
  "compilerOptions": {
    "noImplicitAny": false
  }
}
```

**Step 2:** Add types to new code

```typescript
// New functions with types
function createUser(email: string, password: string): User {
  // ...
}
```

**Step 3:** Add types to existing code

```typescript
// Old function (before)
function getUser(id) {
  return prisma.user.findUnique({ where: { id } });
}

// Add types (after)
function getUser(id: number): Promise<User | null> {
  return prisma.user.findUnique({ where: { id } });
}
```

**Step 4:** Enable strict mode

```json
{
  "compilerOptions": {
    "strict": true
  }
}
```

## Related Documentation

- **Code Style:** [Code Style Guide](code-style.md)
- **Testing:** [Testing Guide](testing.md)
- **API:** [API Architecture](../architecture/api-structure.md)
- **Frontend:** [Frontend Architecture](../architecture/frontend-structure.md)

## Summary

You now know:
- ✅ TypeScript type system fundamentals
- ✅ Common V2 patterns (Prisma, Drizzle, Zod, React)
- ✅ Type safety best practices (avoid any, type guards)
- ✅ V2-specific gotchas and solutions
- ✅ Custom utility types
- ✅ Performance optimization
- ✅ Gradual migration from JavaScript

**Quick Reference:**
```typescript
// Prisma types
import { User, Prisma } from '@prisma/client';

// Zod types
const schema = z.object({ email: z.string().email() });
type Input = z.infer<typeof schema>;

// React types
interface Props {
  user: User;
  onEdit?: (user: User) => void;
}

// Type guards
function isUser(obj: unknown): obj is User {
  return typeof obj === 'object' && obj !== null && 'id' in obj;
}

// Utility types
type UpdateInput = Partial<User>;
type UserPreview = Pick<User, 'id' | 'email'>;
```
