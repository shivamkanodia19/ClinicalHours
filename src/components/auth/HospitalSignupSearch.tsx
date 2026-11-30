import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Search, MapPin, X } from "lucide-react";
import type { HospitalOption } from "./types";

export type { HospitalOption };

interface HospitalSignupSearchProps {
  hospitalSearchQuery: string;
  onSearchQueryChange: (value: string) => void;
  hospitalSearchResults: HospitalOption[];
  hospitalSearchLoading: boolean;
  showSearchResults: boolean;
  onShowSearchResults: (show: boolean) => void;
  selectedOpportunity: HospitalOption | null;
  debouncedHospitalSearch: string;
  onSelect: (hospital: HospitalOption) => void;
  onClear: () => void;
  disabled: boolean;
}

const HospitalSignupSearch = ({
  hospitalSearchQuery,
  onSearchQueryChange,
  hospitalSearchResults,
  hospitalSearchLoading,
  showSearchResults,
  onShowSearchResults,
  selectedOpportunity,
  debouncedHospitalSearch,
  onSelect,
  onClear,
  disabled,
}: HospitalSignupSearchProps) => {
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="hospital-search">Hospital / Facility Name</Label>
        {selectedOpportunity ? (
          <div className="flex items-center gap-2 rounded-md border border-border bg-surface-sunken p-3">
            <div className="flex-1 min-w-0">
              <p className="break-words text-ui font-medium text-foreground">{selectedOpportunity.name}</p>
              <p className="flex items-start gap-1 break-words text-meta text-muted-foreground">
                <MapPin className="h-3 w-3 shrink-0" />
                {selectedOpportunity.location}
              </p>
            </div>
            <span className="shrink-0 text-meta text-indigo">{selectedOpportunity.type}</span>
            <button
              type="button"
              onClick={onClear}
              className="rounded-sm text-muted-foreground transition-[color] duration-150 hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              id="hospital-search"
              type="text"
              placeholder="Search for your hospital or clinic..."
              value={hospitalSearchQuery}
              onChange={(e) => {
                onSearchQueryChange(e.target.value);
                onShowSearchResults(true);
              }}
              onFocus={() => {
                if (hospitalSearchResults.length > 0) onShowSearchResults(true);
              }}
              disabled={disabled}
              className="pl-9"
              autoComplete="off"
            />
            {hospitalSearchLoading && (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
            )}
            {/* Search results dropdown */}
            {showSearchResults && hospitalSearchResults.length > 0 && (
              <div className="absolute z-50 mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-border bg-popover shadow-md">
                {hospitalSearchResults.map((opp) => (
                  <button
                    key={opp.id}
                    type="button"
                    className="w-full border-b border-border px-3 py-2 text-left transition-[background-color] duration-150 last:border-0 hover:bg-accent"
                    onClick={() => onSelect(opp)}
                  >
                    <p className="break-words text-ui font-medium text-foreground">{opp.name}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="flex min-w-0 flex-1 items-start gap-1 break-words text-meta text-muted-foreground">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {opp.location}
                      </span>
                      <span className="shrink-0 text-meta text-indigo">{opp.type}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
            {showSearchResults && debouncedHospitalSearch.trim() && !hospitalSearchLoading && hospitalSearchResults.length === 0 && (
              <div className="absolute z-50 mt-1 w-full rounded-md border border-border bg-popover p-3 shadow-md">
                <p className="text-ui text-muted-foreground">No match. Try the name the way it appears on the hospital's website.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default HospitalSignupSearch;
