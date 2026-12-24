import { DurableObject } from 'cloudflare:workers';

type Pairing = { room: string; expires: number };

export class GameKeys extends DurableObject {
  private initialize() {
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS attempts (kind TEXT, at INTEGER)');
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, expires INTEGER)');
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS pairing (room TEXT, expires INTEGER)');
  }

  async allow(kind: 'create' | 'join' | 'tool', now: number, amount = 1): Promise<boolean> {
    this.initialize();
    const sql = this.ctx.storage.sql;
    const window = kind === 'create' ? 3_600_000 : kind === 'join' ? 60_000 : 1000;
    const limit = kind === 'tool' ? 20 : 10;
    sql.exec('DELETE FROM attempts WHERE kind = ? AND at <= ?', kind, now - window);
    const count = sql.exec<{ count: number }>('SELECT count(*) AS count FROM attempts WHERE kind = ?', kind).one().count;
    if (count + amount > limit) return false;
    for (let index = 0; index < amount; index++) sql.exec('INSERT INTO attempts VALUES (?, ?)', kind, now);
    await this.ctx.storage.setAlarm(now + 3_600_000);
    return true;
  }

  async reserveRoom(code: string, now: number, expires: number): Promise<boolean> {
    this.initialize();
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM rooms WHERE expires <= ?', now);
    if (sql.exec<{ count: number }>('SELECT count(*) AS count FROM rooms').one().count >= 3) return false;
    sql.exec('INSERT OR REPLACE INTO rooms VALUES (?, ?)', code, expires);
    await this.ctx.storage.setAlarm(now + 3_600_000);
    return true;
  }

  extendRoom(code: string, expires: number) {
    this.initialize();
    this.ctx.storage.sql.exec('UPDATE rooms SET expires = max(expires, ?) WHERE code = ?', expires, code);
  }

  releaseRoom(code: string) {
    this.initialize();
    this.ctx.storage.sql.exec('DELETE FROM rooms WHERE code = ?', code);
  }

  async reservePair(room: string, now: number, expires: number): Promise<boolean> {
    this.initialize();
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM pairing WHERE expires <= ?', now);
    if (sql.exec('SELECT room FROM pairing').toArray().length) return false;
    sql.exec('INSERT INTO pairing VALUES (?, ?)', room, expires);
    await this.ctx.storage.setAlarm(expires);
    return true;
  }

  takePair(now: number): string | null {
    this.initialize();
    const sql = this.ctx.storage.sql;
    const pair = sql.exec<Pairing>('SELECT room, expires FROM pairing').toArray()[0];
    sql.exec('DELETE FROM pairing');
    return pair && pair.expires > now ? pair.room : null;
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
