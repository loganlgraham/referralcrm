Source: https://docs.followupboss.com/reference/events-get

---
updatedAt: 2026-11-10T14:09:03.000Z
agentTools:
  projectIndex: https://docs.followupboss.com/llms.txt
---

# /events

Search for events.

> 🚧 Restricted Results
>
> Some lead events are not accessible via API and are only visible within the Follow Up Boss application.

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
    "/events": {
      "get": {
        "summary": "/events",
        "description": "Search for events.",
        "operationId": "events-get",
        "parameters": [
          {
            "name": "limit",
            "in": "query",
            "description": "Number of results to return. (Max 100.)",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 10
            }
          },
          {
            "name": "next",
            "in": "query",
            "description": "To get the next page of results, set this to the value returned in _metadata.next, or use the URL from _metadata.nextLink directly.",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "offset",
            "in": "query",
            "description": "Specifies the number of rows to skip, before starting to return results.  (For more efficient paging, please use the \"next\" parameter instead.)",
            "schema": {
              "type": "integer",
              "format": "int32",
              "default": 0
            }
          },
          {
            "name": "personId",
            "in": "query",
            "description": "Find all events related to a person.",
            "schema": {
              "type": "integer",
              "format": "int32"
            }
          },
          {
            "name": "type",
            "in": "query",
            "description": "Comma separated list of one or more of the following: \"Registration\", \"Inquiry\", \"Seller Inquiry\", \"Property Inquiry\", \"General Inquiry\", \"Viewed Property\", \"Saved Property\", \"Visited Website\", \"Incoming Call\", \"Unsubscribed\", \"Property Search\", \"Saved Property Search\", \"Visited Open House\" or \"Viewed Page\".",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "hasProperty",
            "in": "query",
            "description": "Filters based on whether a property is associated with an event or not.",
            "schema": {
              "type": "boolean"
            }
          },
          {
            "name": "propertyAddress",
            "in": "query",
            "description": "Searches property addresses for a given value, including partial matches.",
            "schema": {
              "type": "string"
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
                    "value": "{\n  \"_metadata\": {\n    \"collection\": \"events\",\n    \"offset\": 0,\n    \"limit\": 1,\n    \"total\": 1000,\n    \"next\": \"eyJzaW5jZUlkIjoxMjYzMn0\",\n    \"nextLink\": \"https://api.reclients.com/v1/events?updatedAfter=1980-01-01T00%3A00%3A00Z&next=eyJzaW5jZUlkIjoxMjYzMn0\"\n  },\n  \"events\": [\n    {\n      \"id\": 132,\n      \"created\": \"2014-05-05T19:38:27Z\",\n      \"updated\": \"2014-05-05T19:38:27Z\",\n      \"personId\": 12264,\n      \"message\": \"I am interested in 6825 Mulholland Dr, ...\",\n      \"description\": \"Move-in: 12/28/2013\",\n      \"noteId\": 32,\n      \"source\": \"Zillow\",\n      \"type\": \"Property Inquiry\",\n      \"property\": {\n        \"street\": \"6825 Mulholland Dr\",\n        \"city\": \"Los Angeles\",\n        \"state\": \"CA\",\n        \"code\": \"90068\",\n        \"mlsNumber\": \"14729339\",\n        \"price\": \"310000\",\n        \"forRent\": \"0\",\n        \"url\": \"http://www.zillow.com/homedetails/6825-Mulholland-Dr-Los-Angeles-CA-90068/2109065822_zpid/\",\n        \"type\": \"Residential\",\n        \"bedrooms\": \"0\",\n        \"bathrooms\": null,\n        \"area\": null,\n        \"lot\": null\n      },\n      \"propertySearch\": {\n        \"type\": \"Residential\",\n        \"neighborhood\": \"Hollywood\",\n        \"city\": \"Los Angeles\",\n        \"state\": \"CA\",\n        \"code\": \"90068\",\n        \"minPrice\": 300000,\n        \"maxPrice\": 500000,\n        \"minBedrooms\": 0,\n        \"maxBedrooms\": 2,\n        \"minBathrooms\": 1,\n        \"maxBathrooms\": 2,\n        \"minArea\": 100,\n        \"maxArea\": 1200,\n        \"forRent\": 0,\n        \"action\": \"ADD\",\n        \"maxHoaFee\": 0,\n        \"zillowSsid\": \"1234\",\n        \"keywordList\": [\"Downtown\"],\n        \"statusTypes\": [\n            \"pending\",\n            \"recently closed\"\n        ],\n        \"minYearBuilt\": 1930,\n        \"minParkingSpot\": 1\n      },\n      \"pageTitle\": null,\n      \"pageUrl\": null,\n      \"pageDuration\": 0\n    }\n  ]\n}"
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
                          "example": "events"
                        },
                        "offset": {
                          "type": "integer",
                          "example": 0,
                          "default": 0
                        },
                        "limit": {
                          "type": "integer",
                          "example": 1,
                          "default": 0
                        },
                        "total": {
                          "type": "integer",
                          "example": 1000,
                          "default": 0
                        },
                        "next": {
                          "type": "string",
                          "example": "eyJzaW5jZUlkIjoxMjYzMn0"
                        },
                        "nextLink": {
                          "type": "string",
                          "example": "https://api.reclients.com/v1/events?updatedAfter=1980-01-01T00%3A00%3A00Z&next=eyJzaW5jZUlkIjoxMjYzMn0"
                        }
                      }
                    },
                    "events": {
                      "type": "array",
                      "items": {
                        "type": "object",
                        "properties": {
                          "id": {
                            "type": "integer",
                            "example": 132,
                            "default": 0
                          },
                          "created": {
                            "type": "string",
                            "example": "2014-05-05T19:38:27Z"
                          },
                          "updated": {
                            "type": "string",
                            "example": "2014-05-05T19:38:27Z"
                          },
                          "personId": {
                            "type": "integer",
                            "example": 12264,
                            "default": 0
                          },
                          "message": {
                            "type": "string",
                            "example": "I am interested in 6825 Mulholland Dr, ..."
                          },
                          "description": {
                            "type": "string",
                            "example": "Move-in: 12/28/2013"
                          },
                          "noteId": {
                            "type": "integer",
                            "example": 32,
                            "default": 0
                          },
                          "source": {
                            "type": "string",
                            "example": "Zillow"
                          },
                          "type": {
                            "type": "string",
                            "example": "Property Inquiry"
                          },
                          "property": {
                            "type": "object",
                            "properties": {
                              "street": {
                                "type": "string",
                                "example": "6825 Mulholland Dr"
                              },
                              "city": {
                                "type": "string",
                                "example": "Los Angeles"
                              },
                              "state": {
                                "type": "string",
                                "example": "CA"
                              },
                              "code": {
                                "type": "string",
                                "example": "90068"
                              },
                              "mlsNumber": {
                                "type": "string",
                                "example": "14729339"
                              },
                              "price": {
                                "type": "string",
                                "example": "310000"
                              },
                              "forRent": {
                                "type": "string",
                                "example": "0"
                              },
                              "url": {
                                "type": "string",
                                "example": "http://www.zillow.com/homedetails/6825-Mulholland-Dr-Los-Angeles-CA-90068/2109065822_zpid/"
                              },
                              "type": {
                                "type": "string",
                                "example": "Residential"
                              },
                              "bedrooms": {
                                "type": "string",
                                "example": "0"
                              },
                              "bathrooms": {},
                              "area": {},
                              "lot": {}
                            }
                          },
                          "propertySearch": {
                            "type": "object",
                            "properties": {
                              "type": {
                                "type": "string",
                                "example": "Residential"
                              },
                              "neighborhood": {
                                "type": "string",
                                "example": "Hollywood"
                              },
                              "city": {
                                "type": "string",
                                "example": "Los Angeles"
                              },
                              "state": {
                                "type": "string",
                                "example": "CA"
                              },
                              "code": {
                                "type": "string",
                                "example": "90068"
                              },
                              "minPrice": {
                                "type": "integer",
                                "example": 300000,
                                "default": 0
                              },
                              "maxPrice": {
                                "type": "integer",
                                "example": 500000,
                                "default": 0
                              },
                              "minBedrooms": {
                                "type": "integer",
                                "example": 0,
                                "default": 0
                              },
                              "maxBedrooms": {
                                "type": "integer",
                                "example": 2,
                                "default": 0
                              },
                              "minBathrooms": {
                                "type": "integer",
                                "example": 1,
                                "default": 0
                              },
                              "maxBathrooms": {
                                "type": "integer",
                                "example": 2,
                                "default": 0
                              },
                              "minArea": {
                                "type": "integer",
                                "example": 100,
                                "default": 0
                              },
                              "maxArea": {
                                "type": "integer",
                                "example": 1200,
                                "default": 0
                              },
                              "forRent": {
                                "type": "integer",
                                "example": 0,
                                "default": 0
                              },
                              "action": {
                                "type": "string",
                                "example": "ADD"
                              },
                              "maxHoaFee": {
                                "type": "integer",
                                "example": 0,
                                "default": 0
                              },
                              "zillowSsid": {
                                "type": "string",
                                "example": "1234"
                              },
                              "keywordList": {
                                "type": "array",
                                "items": {
                                  "type": "string",
                                  "example": "Downtown"
                                }
                              },
                              "statusTypes": {
                                "type": "array",
                                "items": {
                                  "type": "string",
                                  "example": "pending"
                                }
                              },
                              "minYearBuilt": {
                                "type": "integer",
                                "example": 1930,
                                "default": 0
                              },
                              "minParkingSpot": {
                                "type": "integer",
                                "example": 1,
                                "default": 0
                              }
                            }
                          },
                          "pageTitle": {},
                          "pageUrl": {},
                          "pageDuration": {
                            "type": "integer",
                            "example": 0,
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
