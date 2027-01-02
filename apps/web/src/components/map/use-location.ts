import type { SiteLocationResponse } from "@asc/contracts";
import type { GeoPoint } from "@asc/domain";
import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { getSiteLocation, type Placeable, resetLocation, setLocation } from "@/lib/api-client";

/** Une recherche d'adresse prend une ou deux secondes : on regarde souvent, et pas longtemps. */
export const LOCATION_REFRESH_MS = 1_500;

export function useSiteLocation(
  token: string,
  siteId: string,
): UseQueryResult<SiteLocationResponse> {
  return useQuery({
    queryKey: ["location", siteId],
    queryFn: () => getSiteLocation(token, siteId),
    enabled: token !== "",
    // La recherche a pu finir depuis la dernière lecture.
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.location.status === "pending" && state.data.isAddressServiceAvailable
        ? LOCATION_REFRESH_MS
        : false,
  });
}

/** Écrit une position, ou l'oublie avec `null`. */
export function useChangeLocation(
  token: string,
  siteId: string,
  target: Placeable,
  onDone: () => void,
): UseMutationResult<SiteLocationResponse, Error, GeoPoint | null> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (point: GeoPoint | null) =>
      point === null ? resetLocation(token, target) : setLocation(token, target, point),
    onSuccess: async (response) => {
      queryClient.setQueryData(["location", siteId], response);
      onDone();
      await queryClient.invalidateQueries({ queryKey: ["map"] });
    },
  });
}
