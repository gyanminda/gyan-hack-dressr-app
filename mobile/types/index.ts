export type Event =
  | 'wedding'
  | 'reception'
  | 'office'
  | 'traditional'
  | 'festival'
  | 'party'
  | 'date'
  | 'casual';

export type Style = 'traditional' | 'modern' | 'fusion';

export type OutfitSource = 'feed' | 'explore' | 'profile' | 'results';

export type FeedFilter = 'trending' | Event;

export type OutfitDetails = {
  apparel?: string;
  jewelry?: string;
  footwear?: string;
  accessories?: string;
  setting?: string;
  // Attribution fields populated by the Unsplash ingestion. Present
  // on curated outfits; absent on user-generated ones.
  source?: 'unsplash' | string;
  photographer?: string;
  photographer_username?: string;
  photographer_url?: string;
  unsplash_url?: string;
  license?: string;
};

export type OutfitSummary = {
  id: string;
  image_url: string;
  title: string;
  description?: string | null;
  tags?: string[];
  outfit_details?: OutfitDetails;
};

export type OutfitFull = OutfitSummary & {
  event: string;
  style: string;
  created_at: string;
  is_saved: boolean;
  is_curated: boolean;
  creator_handle?: string | null;
};

export type OutfitListResponse = {
  outfits: OutfitFull[];
  next_cursor?: string | null;
};

export type UserAttributes = {
  gender: 'male' | 'female' | 'non_binary' | 'unknown';
  age_bracket: 'child' | 'teen' | 'young_adult' | 'adult' | 'mature';
  skin_tone: 'fair' | 'medium' | 'tan' | 'dark';
  body_type?: 'slim' | 'average' | 'athletic' | 'plus';
  hair_style?: 'short' | 'medium' | 'long' | 'bald';
  confidence?: number;
};

export type GenerateOutfitsResponse = {
  request_id: string;
  outfits: OutfitSummary[];
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    request_id: string;
  };
};
