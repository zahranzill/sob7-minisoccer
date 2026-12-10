import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { MAX_IMAGE_UPLOAD_BYTES } from '@/lib/image-upload';
import { extractIpFromHeaders } from '@/lib/request-meta';
import { csrfForbiddenResponse, handleRouteError, verifySameOriginRequest } from '@/lib/security';
import { requireRole } from '@/modules/auth/guards';
import {
  getCanteenItemPhotoBinary,
  removeCanteenItemPhoto,
  uploadCanteenItemPhoto,
} from '@/modules/inventory/service';

function revalidateCanteenPaths() {
  revalidatePath('/admin/kantin');
  revalidatePath('/admin');
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const { id } = await context.params;
    const photo = await getCanteenItemPhotoBinary(actor, id);

    if (!photo) {
      return NextResponse.json({ error: 'Foto produk kantin tidak ditemukan.' }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(photo.bytes), {
      status: 200,
      headers: {
        'Content-Type': photo.mimeType,
        'Content-Disposition': `inline; filename="${photo.fileName}"`,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return handleRouteError(error, 'GET /api/admin/canteen/[id]/photo');
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!verifySameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  try {
    const actor = await requireRole(['admin']);
    const { id } = await context.params;

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: 'Format formulir upload tidak valid.' }, { status: 400 });
    }

    const rawFile = formData.get('photo');
    if (!(rawFile instanceof File) || rawFile.size === 0) {
      return NextResponse.json(
        { error: 'Pilih file foto produk (PNG, JPG, atau WebP) terlebih dahulu.' },
        { status: 400 },
      );
    }

    if (rawFile.size > MAX_IMAGE_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: 'Ukuran foto produk maksimal 5 MB.' },
        { status: 400 },
      );
    }

    const bytes = new Uint8Array(await rawFile.arrayBuffer());
    const result = await uploadCanteenItemPhoto(
      actor,
      {
        itemId: id,
        fileName: rawFile.name,
        fileBytes: bytes,
      },
      {
        ipAddress: extractIpFromHeaders(request.headers),
        userAgent: request.headers.get('user-agent'),
      },
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    revalidateCanteenPaths();
    return NextResponse.json({ item: result.data }, { status: 200 });
  } catch (error) {
    return handleRouteError(error, 'POST /api/admin/canteen/[id]/photo');
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!verifySameOriginRequest(request)) {
    return csrfForbiddenResponse();
  }

  try {
    const actor = await requireRole(['admin']);
    const { id } = await context.params;

    const result = await removeCanteenItemPhoto(
      actor,
      { itemId: id },
      {
        ipAddress: extractIpFromHeaders(request.headers),
        userAgent: request.headers.get('user-agent'),
      },
    );

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    revalidateCanteenPaths();
    return NextResponse.json({ item: result.data }, { status: 200 });
  } catch (error) {
    return handleRouteError(error, 'DELETE /api/admin/canteen/[id]/photo');
  }
}
