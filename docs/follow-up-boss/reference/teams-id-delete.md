Source: https://docs.followupboss.com/reference/teams-id-delete

---
updatedAt: 2026-11-10T14:10:09.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /teams/:id

Delete a team by id.

> 📘 Moving Team Members
>
> If you wish to merge two teams, you can set the optional `moveToTeamId` parameter.  If `moveToTeamId` is set, any members of the team being deleted will be made a member of the specified team.

# OpenAPI definition

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "api-settings",
    "version": "1.0"
  },
  "servers": [
    {
      "url": "https://api.followupboss.com/v1"
    }
  ],
  "components": {
    "securitySchemes": {
      "sec0": {
        "type": "http",
        "scheme": "basic"
      }
    }
  },
  "security": [
    {
      "sec0": []
    }
  ],
  "paths": {
    "/teams/{id}": {
      "delete": {
        "summary": "/teams/:id",
        "description": "Delete a team by id.",
        "operationId": "teams-id-delete",
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "description": "The team id.",
            "schema": {
              "type": "string"
            },
            "required": true
          },
          {
            "name": "moveToTeamId",
            "in": "query",
            "description": "If you wish to merge two teams, use this parameter to indicate that all members of the current team should be made a member of the target team before this team is deleted.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {}
                }
              }
            }
          }
        }
      }
    }
  },
  "x-readme": {
    "headers": [],
    "explorer-enabled": true,
    "proxy-enabled": true
  },
  "x-readme-fauxas": true
}
```
