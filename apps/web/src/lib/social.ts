import {
  isSocialProfileUrl,
  SOCIAL_LABELS,
  SOCIAL_NETWORKS,
  type SocialLinks,
  type SocialNetwork,
} from '@desert-web/shared';

export { SOCIAL_NETWORKS, type SocialLinks, type SocialNetwork };

export interface VisibleSocialLink {
  network: SocialNetwork;
  label: string;
  href: string;
}

/**
 * Only profile links (no spaces at the edges), in SOCIAL_NETWORKS order: empty ones and bare
 * platform home pages (facebook.com/) are skipped. None → [].
 */
export function visibleSocialLinks(links: SocialLinks): VisibleSocialLink[] {
  return SOCIAL_NETWORKS.flatMap((network) => {
    const href = links[network].trim();
    return href && isSocialProfileUrl(network, href)
      ? [{ network, label: SOCIAL_LABELS[network], href }]
      : [];
  });
}
