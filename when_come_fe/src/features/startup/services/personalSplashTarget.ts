/** Display targeting only. Fingerprints do not contain authentication credentials. */
export type PersonalSplashRole = 'owner' | 'jiwu';

/** 지우 계정은 사진만, 본인 계정은 로고 뒤 사진을 표시한다. */
export const PERSONAL_SPLASH_USER_ROLES: Readonly<Record<string, PersonalSplashRole>> = {
  '2762756c641e95302afe8358b89bdda8d7fed3c74ce19b8e9baae9dc6ef7fe6b': 'jiwu',
  '1c97f43a3509c5290bc799afea958329de214e9922ea3149cf70e06fcdad3990': 'owner',
};
export const PERSONAL_SPLASH_USER_HASHES: readonly string[] = Object.keys(PERSONAL_SPLASH_USER_ROLES);
