import { NextResponse } from 'next/server';
import { handleApiError, requirePermission } from '@/lib/permissions';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { parseUploadedFile } from '@/lib/validation/sales-import';

export async function POST(request: Request) {
  try {
    const ctx = await requirePermission('sales:import');

    const rl = checkRateLimit(`import-preview:${ctx.user.id}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Please wait before uploading another file.' },
        { status: 429 },
      );
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No dataset file provided.' }, { status: 400 });
    }

    const parsed = await parseUploadedFile(file);

    return NextResponse.json({
      fileName: parsed.fileName,
      fileType: parsed.fileType,
      fileSizeBytes: parsed.fileSizeBytes,
      totalRows: parsed.rows.length,
      headers: parsed.headers,
      suggestedMapping: parsed.suggestedMapping,
      previewRows: parsed.rows.slice(0, 20),
    });
  } catch (err) {
    if (err instanceof Error && !('status' in err)) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}
