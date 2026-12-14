using System.Net;
using System.Net.Sockets;

namespace MyBookmarks.Server.Metadata;

/// <summary>
/// Decides which addresses the page fetcher may connect to: public internet only. Private,
/// loopback, link-local and other special ranges are refused, so a bookmark can't be used to reach
/// the home network or the cluster.
/// </summary>
public static class AddressGuard
{
    public static bool IsPublic(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        if (address.AddressFamily == AddressFamily.InterNetwork)
        {
            var b = address.GetAddressBytes();
            return !(
                b[0] == 0 ||                                   // "this" network
                b[0] == 10 ||                                  // private
                b[0] == 127 ||                                 // loopback
                (b[0] == 100 && b[1] >= 64 && b[1] <= 127) ||  // carrier-grade NAT
                (b[0] == 169 && b[1] == 254) ||                // link-local, cloud metadata
                (b[0] == 172 && b[1] >= 16 && b[1] <= 31) ||   // private
                (b[0] == 192 && b[1] == 0 && b[2] == 0) ||     // IETF protocol assignments
                (b[0] == 192 && b[1] == 0 && b[2] == 2) ||     // documentation
                (b[0] == 192 && b[1] == 168) ||                // private
                (b[0] == 198 && (b[1] == 18 || b[1] == 19)) || // benchmarking
                (b[0] == 198 && b[1] == 51 && b[2] == 100) ||  // documentation
                (b[0] == 203 && b[1] == 0 && b[2] == 113) ||   // documentation
                b[0] >= 224);                                  // multicast and reserved
        }

        if (address.AddressFamily == AddressFamily.InterNetworkV6)
        {
            if (IPAddress.IsLoopback(address) || address.Equals(IPAddress.IPv6Any) || address.IsIPv6LinkLocal ||
                address.IsIPv6SiteLocal || address.IsIPv6Multicast || address.IsIPv6UniqueLocal)
            {
                return false;
            }

            var b = address.GetAddressBytes();
            // 64:ff9b::/96 (NAT64) could reach IPv4 private ranges; 2001:db8::/32 is documentation.
            if ((b[0] == 0x00 && b[1] == 0x64 && b[2] == 0xff && b[3] == 0x9b) || (b[0] == 0x20 && b[1] == 0x01 && b[2] == 0x0d && b[3] == 0xb8))
            {
                return false;
            }

            return true;
        }

        return false;
    }
}
