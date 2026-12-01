#!/bin/sh
# Blocks staged changes that name anything on the private deny-list.
exec sh .lefthook/lib/check-private.sh staged
