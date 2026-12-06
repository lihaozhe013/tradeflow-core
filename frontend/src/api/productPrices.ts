import { apiRequest } from '@/utils';

export interface ProductPriceLookupParams {
  readonly partnerShortName: string;
  readonly productModel: string;
  readonly date: string;
}

/**
 * Looks up the latest effective product price for a partner and product.
 * Returns null when no price is configured for the requested date.
 */
export async function lookupProductPrice({
  partnerShortName,
  productModel,
  date
}: ProductPriceLookupParams): Promise<number | null> {
  const query = new URLSearchParams({
    partner_short_name: partnerShortName,
    product_model: productModel,
    date
  });

  const response = await apiRequest.get<{ unit_price: number | null }>(
    `/product-prices/auto?${query}`
  );

  return response.unit_price ?? null;
}
