#!/bin/bash
U=$(cat /tmp/tunnel_url.txt); [ -n "$U" ] || exit 1
CF=$(cat /tmp/.cf_token); A=e0d0bc69fd5283afb70042c5ab19915f; NS=b9878554b0dc4d03a5c89a00532ba207
curl -s -X PUT -H "Authorization: Bearer $CF" --data "$U" https://api.cloudflare.com/client/v4/accounts/$A/storage/kv/namespaces/$NS/values/url > /tmp/push.log
curl -s -X PUT -H "Authorization: Bearer $CF" --data "$(date +%s)" https://api.cloudflare.com/client/v4/accounts/$A/storage/kv/namespaces/$NS/values/ts >> /tmp/push.log
