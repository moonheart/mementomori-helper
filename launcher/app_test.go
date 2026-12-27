package main

import "testing"

func TestApplyMirror(t *testing.T) {
	url := "https://github.com/moonheart/mementomori-helper/releases/download/v2.4.0/MementoMori-win-x64.zip"
	if got := applyMirror(url, ""); got != url {
		t.Fatalf("empty mirror modified url: %q", got)
	}
	want := "https://ghproxy.net/" + url
	if got := applyMirror(url, "https://ghproxy.net"); got != want {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestSanitizeVersionName(t *testing.T) {
	if _, err := sanitizeVersionName("../evil"); err == nil {
		t.Fatal("expected error for traversal version")
	}
	if v, err := sanitizeVersionName("v2.4.0"); err != nil || v != "v2.4.0" {
		t.Fatalf("got %q, %v", v, err)
	}
}
