import { NextResponse } from 'next/server';
import { connectDB } from '@server/lib/db';

export async function GET() {
  try {
    await connectDB();
    return NextResponse.json({ status: 'ok', service: 'cadence-web', db: 'connected' });
  } catch (err) {
    return NextResponse.json(
      { status: 'error', service: 'cadence-web', db: 'disconnected', message: (err as Error).message },
      { status: 503 }
    );
  }
}
