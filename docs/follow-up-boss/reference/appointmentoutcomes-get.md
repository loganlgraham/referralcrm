Source: https://docs.followupboss.com/reference/appointmentoutcomes-get

---
updatedAt: 2026-11-10T14:09:51.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /appointmentOutcomes

List appointment outcomes.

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
    "/appointmentOutcomes": {
      "get": {
        "summary": "/appointmentOutcomes",
        "description": "List appointment outcomes.",
        "operationId": "appointmentoutcomes-get",
        "parameters": [
          {
            "name": "sort",
            "in": "query",
            "description": "The sort order can be one of the following: `id`, `name`, `orderWeight` (Note: Prefix the string with a minus (`-`) to sort in descending order (e.g., `-orderWeight`)).",
            "schema": {
              "type": "string",
              "default": "orderWeight"
            }
          },
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. Max 100.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
            }
          },
          {
            "name": "offset",
            "in": "query",
            "description": "Specifies the number of rows to skip before starting to return results.",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 0
            }
          }
        ],
        "responses": {
          "200": {
            "description": "200",
            "content": {
              "application/json": {
                "examples": {
                  "OK": {
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"appointmentoutcomes\",\n    \"offset\": 0,\n    \"limit\": 10,\n    \"total\": 3,\n    \"next\": null,\n    \"nextLink\": null\n  },\n  \"appointmentoutcomes\": [\n    {\n      \"id\": 1,\n      \"name\": \"No show\",\n      \"orderWeight\": 1000\n    },\n    {\n      \"id\": 2,\n      \"name\": \"Working with buyers\",\n      \"orderWeight\": 2000\n    },\n    {\n      \"id\": 3,\n      \"name\": \"Listing obtained\",\n      \"orderWeight\": 3000\n    }\n  ]\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "_metadata": {
                      "type": "object",
                      "properties": {
                        "collection": {
                          "type": "string",
                          "example": "appointmentoutcomes"
                        },
                        "offset": {
                          "type": "integer",
                          "example": 0,
                          "default": 0
                        },
                        "limit": {
                          "type": "integer",
                          "example": 10,
                          "default": 0
                        },
                        "total": {
                          "type": "integer",
                          "example": 3,
                          "default": 0
                        },
                        "next": {},
                        "nextLink": {}
                      }
                    },
                    "appointmentoutcomes": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 1,
                            "default": 0
                          },
                          "name": {
                            "type": "string",
                            "example": "No show"
                          },
                          "orderWeight": {
                            "type": "integer",
                            "example": 1000,
                            "default": 0
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          "400": {
            "description": "400",
            "content": {
              "application/json": {
                "examples": {
                  "Bad Request (Invalid Fields)": {
                    "value": "{\n  \"errorMessage\": \"Invalid field(s) in the fields parameter: [list of invalid fields]\"\n}"
                  }
                },
                "schema": {
                  "type": "object",
                  "properties": {
                    "errorMessage": {
                      "type": "string",
                      "example": "Invalid field(s) in the fields parameter: [list of invalid fields]"
                    }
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
