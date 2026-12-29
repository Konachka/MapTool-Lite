import { networkInterfaces } from 'node:os';
import type { HostAddress } from '@shared/campaigns';

/** Radmin VPN gives every computer an address of the form 26.x.x.x. */
const RADMIN_PREFIX = '26.';
const RADMIN_NAME = 'radmin';
/** Self-assigned when an adapter has no network; nobody can connect to it. */
const LINK_LOCAL_PREFIX = '169.254.';

/** Addresses where players can reach this computer, Radmin VPN first. */
export const hostAddresses = (interfaces = networkInterfaces()): readonly HostAddress[] =>
  Object.entries(interfaces)
    .flatMap(([name, addresses = []]) =>
      addresses
        .filter(({ family, internal }) => family === 'IPv4' && !internal)
        .filter(({ address }) => !address.startsWith(LINK_LOCAL_PREFIX))
        .map(({ address }): HostAddress => {
          const isRadmin =
            address.startsWith(RADMIN_PREFIX) || name.toLowerCase().includes(RADMIN_NAME);
          return { address, kind: isRadmin ? 'radmin' : 'local' };
        }),
    )
    .sort((a, b) => Number(b.kind === 'radmin') - Number(a.kind === 'radmin'));

// Host with an optional port, as people paste it. "26.1.2.3:47800" → ("26.1.2.3", "47800"), "my-pc" → ("my-pc"); rejects "http://26.1.2.3" and "a b".
// https://regex101.com/?flavor=javascript&regex=%5E%28%5B%5Cw.-%5D%2B%29%28%3F%3A%3A%28%5Cd%7B1%2C5%7D%29%29%3F%24&flags=gm&testString=26.1.2.3%3A47800%0Amy-pc%0Ahttp%3A%2F%2F26.1.2.3%0Aa%20b
const ADDRESS = /^([\w.-]+)(?::(\d{1,5}))?$/;

export function parseAddress(
  text: string,
  defaultPort: number,
): { readonly address: string; readonly port: number } | undefined {
  const [, address, port] = ADDRESS.exec(text.trim()) ?? [];
  return address ? { address, port: port ? Number(port) : defaultPort } : undefined;
}
