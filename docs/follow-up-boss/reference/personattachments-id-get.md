Source: https://docs.followupboss.com/reference/personattachments-id-get

---
updatedAt: 2026-11-10T14:09:10.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /personAttachments/:id

Retrieve an attachment by ID.

[block:callout]
{
  "type": "danger",
  "title": "Restricted - Registered Systems Only",
  "body": "External systems requesting to hit this endpoint must be registered with Follow Up Boss. To learn more, see the section on [Identification](https://docs.followupboss.com/reference/identification)."
}
[/block]

[block:callout]
{
  "type": "info",
  "body": "The attachments returned are limited to those **created by your registered system**. No other attachments will be returned.",
  "title": "Response Limitations"
}
[/block]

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
    "/personAttachments/{id}": {
      "get": {
        "summary": "/personAttachments/:id",
        "description": "Retrieve an attachment by ID.",
        "operationId": "personattachments-id-get",
        "parameters": [
          {
            "name": "X-System",
            "in": "header",
            "description": "Registered system name.",
            "required": true,
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "X-System-Key",
            "in": "header",
            "description": "Registered system API key.",
            "required": true,
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "id",
            "in": "path",
            "description": "ID of the attachment.",
            "schema": {
              "type": "integer",
              "format": "int32"
            },
            "required": true
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "Result": {
                    "value": "{\n    \"personId\": 1,\n    \"fileName\": \"test.jpg\",\n    \"fileSize\": null,\n    \"id\": 2,\n    \"mimeType\": \"link\",\n    \"uri\": \"https://test.com/myfile\",\n    \"thumbnailUri\": null,\n    \"status\": \"created\",\n    \"createdAt\": \"2022-11-16T03:44:52Z\",\n    \"createdById\": 1,\n    \"createdByName\": \"Olivia Admin\",\n    \"is_external\": 1,\n    \"system_id\": 123\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "personId": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "fileName": {
                      "type": "string",
                      "example": "test.jpg"
                    },
                    "fileSize": {},
                    "id": {
                      "type": "integer",
                      "example": 2,
                      "default": 0
                    },
                    "mimeType": {
                      "type": "string",
                      "example": "link"
                    },
                    "uri": {
                      "type": "string",
                      "example": "https://test.com/myfile"
                    },
                    "thumbnailUri": {},
                    "status": {
                      "type": "string",
                      "example": "created"
                    },
                    "createdAt": {
                      "type": "string",
                      "example": "2022-11-16T03:44:52Z"
                    },
                    "createdById": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "createdByName": {
                      "type": "string",
                      "example": "Olivia Admin"
                    },
                    "is_external": {
                      "type": "integer",
                      "example": 1,
                      "default": 0
                    },
                    "system_id": {
                      "type": "integer",
                      "example": 123,
                      "default": 0
                    }
                  }
                }
              }
            }
          },
          "403": {
            "description": "403",
            "content": {
              "text/plain": {
                "examples": {
                  "Result": {
                    "value": "Third parties are not authorized to upload attachments via the API."
                  }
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
