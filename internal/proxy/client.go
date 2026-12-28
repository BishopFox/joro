package proxy

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"time"
)

// NewHTTPClient creates an http.Client that optionally routes through a proxy.
// proxyURL may be empty for no proxy. tc may be nil for sensible defaults.
func NewHTTPClient(proxyURL string, tc *TransportConfig) http.Client {
	var transport *http.Transport
	if tc != nil {
		// Clone settings from the TransportConfig but create a new transport
		// so we can safely set a proxy without mutating the shared one.
		transport = &http.Transport{
			ForceAttemptHTTP2:   tc.HTTP2(),
			DisableKeepAlives:   !tc.KeepAlive(),
			TLSClientConfig:     newUpstreamTLSConfig("", nil),
			DialContext:         tc.SOCKSDialContext(),
			TLSHandshakeTimeout: 10 * time.Second,
			// IdleConnTimeout self-closes a stranded idle keep-alive socket even when a
			// caller forgets CloseIdleConnections(), without defeating reuse within the
			// window. ResponseHeaderTimeout is deliberately omitted (unlike buildTransport):
			// these clients carry web-shell traffic that may legitimately buffer output and
			// send headers only at the end, and a header timeout would truncate it. Total
			// duration is bounded per caller instead (the web-shell path uses a context).
			IdleConnTimeout: 90 * time.Second,
		}
	} else {
		transport = &http.Transport{
			ForceAttemptHTTP2:   true,
			TLSClientConfig:     newUpstreamTLSConfig("", nil),
			TLSHandshakeTimeout: 10 * time.Second,
			IdleConnTimeout:     90 * time.Second,
		}
	}

	if proxyURL != "" && proxyURL != "NOPROXY" {
		if u, err := url.Parse(proxyURL); err == nil {
			transport.Proxy = http.ProxyURL(u)
		}
	}

	return http.Client{
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}

// NewOutboundHTTPClient creates an http.Client for a destination that is the operator's own
// infrastructure rather than a target: certificates are verified unless insecure says
// otherwise. See newOutboundTLSConfig for why that differs from NewHTTPClient.
//
// It honors the same SOCKS dialer, because an operator routing Joro's egress through a tunnel
// means all of it. Redirects are never followed, for the reason every send in Joro refuses
// them: the second hop is a destination nothing checked.
func NewOutboundHTTPClient(tc *TransportConfig, insecure bool) http.Client {
	transport := &http.Transport{
		ForceAttemptHTTP2:   true,
		TLSClientConfig:     newOutboundTLSConfig(insecure),
		TLSHandshakeTimeout: 10 * time.Second,
		// See NewHTTPClient: IdleConnTimeout backstops a forgotten CloseIdleConnections();
		// ResponseHeaderTimeout is intentionally not set here.
		IdleConnTimeout: 90 * time.Second,
	}
	if tc != nil {
		transport.DialContext = tc.SOCKSDialContext()
	}
	return http.Client{
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
}

// MakeRequest performs an HTTP request using the provided client with a configurable timeout.
func MakeRequest(method, target string, timeout int64, body io.Reader, client http.Client) ([]byte, string, int, error) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Duration(timeout)*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, method, target, body)
	if err != nil {
		return nil, "", 0, err
	}

	resp, err := client.Do(req)
	if err != nil {
		return nil, "", 0, err
	}
	defer resp.Body.Close()

	bodyBytes, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, "", 0, err
	}

	return bodyBytes, string(bodyBytes), resp.StatusCode, nil
}
