import { supabase } from '@/lib/supabase';
import { z } from 'zod';

const productResponse = z.object({
  errors: z.never().optional(),
  data: z.object({ productSlugByAppStoreId: z.string().min(1).max(100).nullable() }),
});

export async function GET(request: Request) {
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  const appStoreId = new URL(request.url).searchParams.get('id');
  if (!appStoreId || !/^id[1-9]\d{0,18}$/.test(appStoreId)) return Response.json(null, { headers, status: 400 });

  const signal = AbortSignal.timeout(2500);
  try {
    const { data, error } = await supabase
      .from('apps')
      .select('id')
      .eq('app_store_id', appStoreId)
      .abortSignal(signal)
      .maybeSingle();
    if (error) return Response.json(null, { headers, status: 503 });
    if (!data) return Response.json(null, { headers });

    const response = await fetch('https://api.darun.io/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      signal,
      body: JSON.stringify({
        query: /* GraphQL */ `
          query AppStoreProduct($id: String!) {
            productSlugByAppStoreId(appStoreId: $id)
          }
        `,
        variables: { id: appStoreId },
      }),
    });
    if (!response.ok) return Response.json(null, { headers, status: 503 });
    const { productSlugByAppStoreId: slug } = productResponse.parse(await response.json()).data;
    return Response.json(slug ? { slug, appId: data.id } : null, { headers });
  } catch {
    return Response.json(null, { headers, status: 503 });
  }
}
