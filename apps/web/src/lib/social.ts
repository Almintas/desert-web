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
 * Tik profilių nuorodos (be tarpų kraštuose), SOCIAL_NETWORKS tvarka: tuščios ir vien
 * platformos pradžios puslapiai (facebook.com/) praleidžiami. Nė vienos → [].
 */
export function visibleSocialLinks(links: SocialLinks): VisibleSocialLink[] {
  return SOCIAL_NETWORKS.flatMap((network) => {
    const href = links[network].trim();
    return href && isSocialProfileUrl(network, href)
      ? [{ network, label: SOCIAL_LABELS[network], href }]
      : [];
  });
}
