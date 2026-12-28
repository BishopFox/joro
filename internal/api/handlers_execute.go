package api

import (
	"context"
	"net/http"

	"github.com/BishopFox/joro/internal/proxy"
	"github.com/BishopFox/joro/internal/shell"
)

func (s *APIServer) handleExecute(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Target   string `json:"target"`
		Webshell string `json:"webshell"`
		AuthKey  string `json:"authKey"`
		Command  string `json:"command"`
	}
	if err := decodeJSON(r, &body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid JSON")
		return
	}

	if body.Target == "" || body.Webshell == "" || body.AuthKey == "" || body.Command == "" {
		writeError(w, http.StatusBadRequest, "target, webshell, authKey, and command are required")
		return
	}

	client := proxy.NewHTTPClient("", s.transport)
	ctx, cancel := context.WithTimeout(r.Context(), shell.DefaultExecTimeout)
	defer cancel()
	output, err := shell.ExecuteCommand(ctx, body.Target, body.Webshell, body.AuthKey, body.Command, client)
	if err != nil {
		writeJSON(w, http.StatusOK, map[string]string{
			"output": "",
			"error":  err.Error(),
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"output": output,
		"error":  "",
	})
}
