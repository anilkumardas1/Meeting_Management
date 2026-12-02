import { pool, type Db } from '../db/pool.js';

export interface Room {
  id: number;
  name: string;
  capacity: number;
  floor: number;
  amenities: string[];
}

interface RoomRow {
  id: number;
  name: string;
  capacity: number;
  floor: number;
  amenities: string[];
}

const toRoom = (row: RoomRow): Room => ({
  id: row.id,
  name: row.name,
  capacity: row.capacity,
  floor: row.floor,
  amenities: row.amenities,
});

export async function listRooms(db: Db = pool): Promise<Room[]> {
  const { rows } = await db.query<RoomRow>(
    'SELECT id, name, capacity, floor, amenities FROM rooms ORDER BY floor, name',
  );
  return rows.map(toRoom);
}

export async function findRoomById(id: number, db: Db = pool): Promise<Room | null> {
  const { rows } = await db.query<RoomRow>(
    'SELECT id, name, capacity, floor, amenities FROM rooms WHERE id = $1',
    [id],
  );
  return rows[0] ? toRoom(rows[0]) : null;
}

/** Rooms of at least `minCapacity`, smallest first, so availability returns the best fit first. */
export async function listRoomsByCapacity(minCapacity: number, db: Db = pool): Promise<Room[]> {
  const { rows } = await db.query<RoomRow>(
    `SELECT id, name, capacity, floor, amenities
       FROM rooms
      WHERE capacity >= $1
      ORDER BY capacity ASC, name ASC`,
    [minCapacity],
  );
  return rows.map(toRoom);
}
